/**
 * POST|GET /api/webhooks/w/[workspaceId]/inspra
 *
 * Workspace-level Inspra webhook handler for call events.
 * Supports both POST (preferred) and GET (Inspra sends GET when isGetTab=true).
 *
 * Inspra sends a "call completed" webhook with this structure:
 * {
 *   attributes: { agent_id, call_id, call_type, customer_phone, inspra_phone, batch_ref, ... },
 *   chat_context: { items: [ { role, content, type, ... }, ... ] },
 *   recording_url: "https://...",
 *   total_duration: 56,
 *   room: "call-uuid",
 *   end_reason: "Unknown",
 *   participant_identity: "unknown"
 * }
 *
 * Also supports structured event format:
 * { event: "call_started" | "call_ended" | "call_analyzed", call: { ... } }
 *
 * Flow:
 * 1. Inspra sends webhook with agentId in payload
 * 2. Handler looks up agent by external_agent_id + workspace_id
 * 3. Creates/updates conversation record
 * 4. Processes billing if call ended
 * 5. Recalculates agent stats
 * 6. Indexes to Algolia
 * 7. Updates campaign stats if batch call
 * 8. Forwards to CRM webhook if configured
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { createClient } from "@supabase/supabase-js"
import { processCallCompletion } from "@/lib/billing/usage"
import { indexCallLogToAlgolia } from "@/lib/algolia"
import type { AgentProvider, Conversation } from "@/types/database.types"
import type { InspraSayEvent, InspraCallAnalysis } from "@/lib/integrations/inspra/types"
import { Prisma } from "@/lib/generated/prisma"

export const dynamic = "force-dynamic"

// =============================================================================
// TYPES
// =============================================================================

interface InspraCallEvent {
  event: "call_started" | "call_ended" | "call_analyzed"
  call: {
    id: string
    agentId: string
    type?: string
    status?: string
    inspraPhone?: string
    customerPhone?: string
    batchId?: string
    duration?: number
    transcript?: InspraSayEvent[]
    recordingUrl?: string
    callAnalysis?: InspraCallAnalysis
    variables?: Record<string, unknown>
    metadata?: Record<string, unknown>
    createdAt?: string
    connectedAt?: string
    endedAt?: string
  }
}

interface InspraChatContextItem {
  role?: string | null
  content?: string[] | null
  type?: string
  name?: string
  arguments?: string | null
  interrupted?: boolean
  metrics?: Record<string, unknown>
  created_at?: number
  transcript_confidence?: number | null
}

interface InspraWebhookAttributes {
  agent_id?: string
  call_id?: string
  call_type?: string
  customer_phone?: string
  inspra_phone?: string
  batch_ref?: string
  workspace_id?: string
  trunk_id?: string
  variables?: Record<string, unknown>
  agent?: {
    agent_id?: string
    prompt?: string
    first_say?: string | null
    llm_uri?: string
    tts_uri?: string
    functions?: unknown[]
    webhooks?: string[]
  }
  sip_attributes?: Record<string, unknown>
}

interface InspraCallCompletedPayload {
  attributes: InspraWebhookAttributes
  chat_context?: { items?: InspraChatContextItem[] }
  recording_url?: string
  total_duration?: number
  room?: string
  end_reason?: string
  participant_identity?: string
}

interface InspraFunctionCall {
  function: string
  call_id?: string
  agent_id?: string
  parameters?: Record<string, unknown>
}

type InspraWebhookPayload = InspraCallEvent | InspraFunctionCall | InspraCallCompletedPayload | Record<string, unknown>

interface RouteContext {
  params: Promise<{ workspaceId: string }>
}

// =============================================================================
// SUPABASE ADMIN CLIENT
// =============================================================================

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Missing Supabase environment variables")
  }
  return createClient(supabaseUrl, supabaseServiceKey)
}

// =============================================================================
// MAIN HANDLER
// =============================================================================

export async function POST(request: NextRequest, { params }: RouteContext) {
  const { workspaceId } = await params

  try {
    const rawBody = await request.text()

    console.log(`[Inspra Webhook W/${workspaceId}] Received webhook`)
    console.log(`[Inspra Webhook] Raw body length: ${rawBody.length}`)

    let body: Record<string, unknown>
    try {
      body = JSON.parse(rawBody)
    } catch {
      console.error(`[Inspra Webhook W/${workspaceId}] Invalid JSON body`)
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 })
    }

    const payload = body as InspraWebhookPayload

    if (!prisma) {
      console.error("[Inspra Webhook] Prisma not configured")
      return NextResponse.json(
        { error: "Database not configured" },
        { status: 500 }
      )
    }

    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, partnerId: true },
    })

    if (!workspace) {
      console.error(`[Inspra Webhook] Workspace not found: ${workspaceId}`)
      return NextResponse.json(
        { error: "Workspace not found" },
        { status: 404 }
      )
    }

    // =========================================================================
    // FORMAT 1: Inspra "call completed" webhook with attributes + chat_context
    // This is the ACTUAL format Inspra sends when a call ends
    // =========================================================================
    if ("attributes" in payload && "chat_context" in payload) {
      const completedPayload = payload as InspraCallCompletedPayload
      const attrs = completedPayload.attributes

      console.log(`[Inspra Webhook W/${workspaceId}] Call completed payload detected`, {
        room: completedPayload.room,
        agent_id: attrs.agent_id,
        call_type: attrs.call_type,
        customer_phone: attrs.customer_phone,
        duration: completedPayload.total_duration,
        end_reason: completedPayload.end_reason,
        has_recording: !!completedPayload.recording_url,
        chat_items: completedPayload.chat_context?.items?.length || 0,
      })

      await handleInspraCallCompleted(
        completedPayload,
        workspaceId,
        workspace.partnerId
      )

      return NextResponse.json({ received: true })
    }

    // =========================================================================
    // FORMAT 2: Structured event format { event, call }
    // =========================================================================
    if ("event" in payload && "call" in payload) {
      const callPayload = payload as InspraCallEvent
      console.log(
        `[Inspra Webhook W/${workspaceId}] Event: ${callPayload.event}`
      )

      switch (callPayload.event) {
        case "call_started":
          await handleCallStarted(
            callPayload,
            workspaceId,
            workspace.partnerId
          )
          break

        case "call_ended":
          await handleCallEnded(
            callPayload,
            workspaceId,
            workspace.partnerId
          )
          break

        case "call_analyzed":
          await handleCallAnalyzed(callPayload, workspaceId)
          break

        default:
          console.log(
            `[Inspra Webhook] Unhandled event: ${callPayload.event}`
          )
      }

      return NextResponse.json({ received: true })
    }

    // =========================================================================
    // FORMAT 3: Function call { function, agent_id, parameters }
    // =========================================================================
    if ("function" in payload) {
      const funcPayload = payload as InspraFunctionCall
      console.log(
        `[Inspra Webhook W/${workspaceId}] Function call: ${funcPayload.function}`
      )
      const result = await handleFunctionCall(funcPayload, workspaceId)
      return NextResponse.json(result)
    }

    // =========================================================================
    // FORMAT 4: Unwrapped direct call data { id, agentId, status, ... }
    // =========================================================================
    if ("id" in payload && "agentId" in payload) {
      const status = (payload as Record<string, unknown>).status as string | undefined
      const isEnded = ["completed", "ended", "failed", "error", "no-answer", "no_answer"].includes(status || "")

      const syntheticEvent: InspraCallEvent = {
        event: isEnded ? "call_ended" : "call_started",
        call: payload as unknown as InspraCallEvent["call"],
      }
      console.log(
        `[Inspra Webhook W/${workspaceId}] Unwrapped payload, synthetic event: ${syntheticEvent.event}`
      )

      if (isEnded) {
        await handleCallEnded(syntheticEvent, workspaceId, workspace.partnerId)
      } else {
        await handleCallStarted(syntheticEvent, workspaceId, workspace.partnerId)
      }
      return NextResponse.json({ received: true })
    }

    // =========================================================================
    // FORMAT 5: attributes-only (no chat_context) — partial/status update
    // =========================================================================
    if ("attributes" in payload) {
      const attrs = (payload as { attributes: InspraWebhookAttributes }).attributes
      console.log(
        `[Inspra Webhook W/${workspaceId}] Attributes-only payload (partial update)`,
        { agent_id: attrs.agent_id, call_id: attrs.call_id, room: (payload as Record<string, unknown>).room }
      )
      return NextResponse.json({ received: true })
    }

    console.warn(
      `[Inspra Webhook W/${workspaceId}] Unknown payload type:`,
      Object.keys(payload)
    )
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error(`[Inspra Webhook W/${workspaceId}] Error:`, error)
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 }
    )
  }
}

// =============================================================================
// INSPRA CALL COMPLETED HANDLER (attributes + chat_context format)
// =============================================================================

async function handleInspraCallCompleted(
  payload: InspraCallCompletedPayload,
  workspaceId: string,
  partnerId: string
) {
  if (!prisma) return

  const attrs = payload.attributes
  const callId = payload.room || attrs.call_id || ""
  const agentId = attrs.agent_id || ""
  const batchRef = attrs.batch_ref || ""
  const customerPhone = attrs.customer_phone || ""
  const inspraPhone = attrs.inspra_phone || ""
  const callType = attrs.call_type || "outbound"
  const durationSeconds = payload.total_duration || 0
  const recordingUrl = payload.recording_url || null
  const endReason = payload.end_reason || "Unknown"

  console.log(`[Inspra Webhook] Processing call completed: callId=${callId}, batchRef=${batchRef}`)

  const agent = await findAgentByInspraId(agentId, workspaceId)
  if (!agent) {
    console.error(
      `[Inspra Webhook] Agent not found for Inspra agent_id: ${agentId} in workspace: ${workspaceId}`
    )
    return
  }

  const transcript = buildTranscriptFromChatContext(payload.chat_context?.items)

  // Find existing conversation — try batchRef first (matches outbound call creation),
  // then fall back to room/call_id
  let conversation = await prisma.conversation.findFirst({
    where: {
      externalId: batchRef,
      workspaceId: workspaceId,
    },
    include: {
      agent: { select: { id: true, name: true, provider: true, config: true } },
    },
  })

  if (!conversation && callId) {
    conversation = await prisma.conversation.findFirst({
      where: {
        externalId: callId,
        workspaceId: workspaceId,
      },
      include: {
        agent: { select: { id: true, name: true, provider: true, config: true } },
      },
    })
  }

  const direction: "inbound" | "outbound" =
    callType.toLowerCase().includes("inbound") ? "inbound" : "outbound"

  const mappedStatus = mapEndReasonToStatus(endReason, durationSeconds)

  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        externalId: batchRef || callId,
        workspaceId: workspaceId,
        agentId: agent.id,
        direction,
        status: mappedStatus,
        startedAt: new Date(),
        endedAt: new Date(),
        durationSeconds,
        transcript,
        recordingUrl,
        phoneNumber: customerPhone || null,
        metadata: {
          provider: "inspra",
          call_type: callType,
          inspra_agent_id: agentId,
          inspra_phone: inspraPhone,
          inspra_call_id: callId,
          batch_ref: batchRef,
          end_reason: endReason,
        },
      },
      include: {
        agent: { select: { id: true, name: true, provider: true, config: true } },
      },
    })
    console.log(`[Inspra Webhook] Created conversation: ${conversation.id}`)
  } else {
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        status: mappedStatus,
        endedAt: new Date(),
        durationSeconds,
        transcript: transcript || conversation.transcript,
        recordingUrl: recordingUrl || conversation.recordingUrl,
        phoneNumber: customerPhone || conversation.phoneNumber,
        metadata: {
          ...((conversation.metadata as object) || {}),
          inspra_call_id: callId,
          batch_ref: batchRef,
          end_reason: endReason,
          inspra_phone: inspraPhone,
        } as Prisma.InputJsonValue,
      },
    })
    console.log(
      `[Inspra Webhook] Updated conversation ${conversation.id}: status=${mappedStatus}, duration=${durationSeconds}s`
    )
  }

  // =========================================================================
  // BILLING
  // =========================================================================
  const billingResult = await processCallCompletion({
    conversationId: conversation.id,
    workspaceId,
    partnerId,
    durationSeconds,
    provider: "inspra",
    externalCallId: batchRef || callId,
  })

  if (billingResult.success) {
    console.log(`[Inspra Webhook] Billing processed: ${billingResult.minutesAdded} minutes`)
  } else {
    console.error(`[Inspra Webhook] Billing failed: ${billingResult.error || billingResult.reason}`)
  }

  // =========================================================================
  // RECALCULATE AGENT STATS (idempotent, from conversations table)
  // =========================================================================
  try {
    const supabase = getSupabaseAdmin()
    await recalculateAgentStats(supabase, agent.id)
  } catch (err) {
    console.error("[Inspra Webhook] Agent stats recalculation error:", err)
  }

  // =========================================================================
  // ALGOLIA INDEXING
  // =========================================================================
  const finalConversation = await prisma.conversation.findUnique({
    where: { id: conversation.id },
  })

  if (conversation.agent && finalConversation) {
    try {
      const indexResult = await indexCallLogToAlgolia({
        conversation: finalConversation as unknown as Conversation,
        workspaceId,
        partnerId,
        agentName: conversation.agent.name || "Unknown Agent",
        agentProvider: (conversation.agent.provider as AgentProvider) || "inspra",
      })
      if (indexResult.success) {
        console.log(`[Inspra Webhook] Algolia index SUCCESS for call: ${callId}`)
      } else {
        console.warn(`[Inspra Webhook] Algolia indexing SKIPPED: ${indexResult.reason}`)
      }
    } catch (err) {
      console.error("[Inspra Webhook] Algolia indexing failed:", err)
    }
  }

  // =========================================================================
  // CAMPAIGN CONTINUATION
  // =========================================================================
  const campaignCallId = batchRef || callId
  await handleCampaignCallEnded(campaignCallId, workspaceId, {
    callStatus: mappedStatus === "completed" ? "completed" : "failed",
    durationSeconds,
    customerPhone,
    batchRef: batchRef || undefined,
  })

  // =========================================================================
  // CRM WEBHOOK FORWARDING
  // =========================================================================
  if (conversation.agent?.config) {
    const agentConfig = conversation.agent.config as Record<string, unknown>
    const crmWebhookUrl = agentConfig?.crm_webhook_url as string | undefined

    if (crmWebhookUrl) {
      console.log(`[Inspra Webhook] Forwarding call data to CRM: ${crmWebhookUrl}`)
      try {
        const crmPayload = {
          callId: callId,
          batchRef: batchRef,
          agentId: agent.id,
          agentName: conversation.agent.name,
          transcript: transcript || null,
          summary: null,
          duration_seconds: durationSeconds,
          total_cost: finalConversation?.totalCost || 0,
          sentiment: null,
          caller_number: customerPhone || null,
          recording_url: recordingUrl || null,
          started_at: conversation.startedAt?.toISOString() || null,
          ended_at: new Date().toISOString(),
          status: mappedStatus,
          direction,
          end_reason: endReason,
          timestamp: new Date().toISOString(),
        }

        const crmResponse = await fetch(crmWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Webhook-Source": "genius365",
            "X-Call-Id": callId,
          },
          body: JSON.stringify(crmPayload),
        })

        if (!crmResponse.ok) {
          console.error(`[Inspra Webhook] CRM webhook returned error: ${crmResponse.status}`)
        } else {
          console.log(`[Inspra Webhook] Successfully forwarded call data to CRM`)
        }
      } catch (crmError) {
        console.error("[Inspra Webhook] Error forwarding call data to CRM:", crmError)
      }
    }
  }

  console.log(`[Inspra Webhook] Call processing complete: ${callId}`)
}

// =============================================================================
// STRUCTURED EVENT HANDLERS (for { event, call } format)
// =============================================================================

async function handleCallStarted(
  payload: InspraCallEvent,
  workspaceId: string,
  _partnerId: string
) {
  const { call } = payload

  if (!prisma) return

  console.log(`[Inspra Webhook] Call started: ${call.id}`)

  const agent = await findAgentByInspraId(call.agentId, workspaceId)

  if (!agent) {
    console.error(
      `[Inspra Webhook] Agent not found for Inspra agent_id: ${call.agentId}`
    )
    return
  }

  let conversation = await prisma.conversation.findFirst({
    where: {
      externalId: call.id,
      workspaceId: workspaceId,
    },
  })

  if (!conversation) {
    conversation = await prisma.conversation.create({
      data: {
        externalId: call.id,
        workspaceId: workspaceId,
        agentId: agent.id,
        direction: call.type?.toLowerCase().includes("inbound")
          ? "inbound"
          : "outbound",
        status: "in_progress",
        startedAt: call.connectedAt
          ? new Date(call.connectedAt)
          : call.createdAt
            ? new Date(call.createdAt)
            : new Date(),
        phoneNumber: call.customerPhone || null,
        metadata: {
          provider: "inspra",
          call_type: call.type,
          inspra_agent_id: call.agentId,
          inspra_phone: call.inspraPhone,
          batch_id: call.batchId,
        },
      },
    })
    console.log(`[Inspra Webhook] Created conversation: ${conversation.id}`)
  } else {
    await prisma.conversation.update({
      where: { id: conversation.id },
      data: {
        status: "in_progress",
        startedAt: call.connectedAt
          ? new Date(call.connectedAt)
          : conversation.startedAt || new Date(),
        phoneNumber: call.customerPhone || conversation.phoneNumber,
        metadata: {
          ...((conversation.metadata as object) || {}),
          inspra_phone: call.inspraPhone,
          batch_id: call.batchId,
        } as Prisma.InputJsonValue,
      },
    })
    console.log(
      `[Inspra Webhook] Updated existing conversation ${conversation.id} to in_progress`
    )
  }
}

async function handleCallEnded(
  payload: InspraCallEvent,
  workspaceId: string,
  partnerId: string
) {
  const { call } = payload

  if (!prisma) {
    console.error("[Inspra Webhook] Prisma not configured")
    return
  }

  console.log(`[Inspra Webhook] Call ended: ${call.id}`)

  let conversation = await prisma.conversation.findFirst({
    where: {
      externalId: call.id,
      workspaceId: workspaceId,
    },
    include: {
      agent: {
        select: { id: true, name: true, provider: true, config: true },
      },
    },
  })

  if (!conversation) {
    const agent = await findAgentByInspraId(call.agentId, workspaceId)

    if (!agent) {
      console.error(
        `[Inspra Webhook] Agent not found for Inspra agent_id: ${call.agentId}`
      )
      return
    }

    conversation = await prisma.conversation.create({
      data: {
        externalId: call.id,
        workspaceId: workspaceId,
        agentId: agent.id,
        direction: call.type?.toLowerCase().includes("inbound")
          ? "inbound"
          : "outbound",
        status: "completed",
        startedAt: call.connectedAt
          ? new Date(call.connectedAt)
          : call.createdAt
            ? new Date(call.createdAt)
            : new Date(),
        endedAt: call.endedAt ? new Date(call.endedAt) : new Date(),
        durationSeconds: call.duration || 0,
        transcript: buildTranscript(call.transcript),
        recordingUrl: call.recordingUrl || null,
        phoneNumber: call.customerPhone || null,
        summary: call.callAnalysis?.summary || null,
        metadata: {
          provider: "inspra",
          call_type: call.type,
          inspra_agent_id: call.agentId,
          inspra_phone: call.inspraPhone,
          batch_id: call.batchId,
        },
      },
      include: {
        agent: {
          select: { id: true, name: true, provider: true, config: true },
        },
      },
    })
    console.log(`[Inspra Webhook] Created conversation: ${conversation.id}`)
  }

  const durationSeconds = call.duration || 0
  const status = mapInspraStatus(call.status)

  await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      status: status,
      endedAt: call.endedAt ? new Date(call.endedAt) : new Date(),
      durationSeconds: durationSeconds,
      transcript:
        buildTranscript(call.transcript) || conversation.transcript,
      recordingUrl: call.recordingUrl || conversation.recordingUrl,
      summary:
        call.callAnalysis?.summary || conversation.summary,
      sentiment: mapInspraSentiment(call.callAnalysis),
      metadata: {
        ...((conversation.metadata as object) || {}),
        inspra_status: call.status || null,
        inspra_variables: call.variables ? JSON.parse(JSON.stringify(call.variables)) : null,
        inspra_disposition_status: call.callAnalysis?.dispositionStatus || null,
        inspra_disposition: call.callAnalysis?.disposition || null,
        inspra_qa_score: call.callAnalysis?.qa?.overallScore ?? null,
      } as Prisma.InputJsonValue,
    },
  })

  console.log(`[Inspra Webhook] Updated conversation: ${conversation.id}`)

  const billingResult = await processCallCompletion({
    conversationId: conversation.id,
    workspaceId: workspaceId,
    partnerId: partnerId,
    durationSeconds: durationSeconds,
    provider: "inspra",
    externalCallId: call.id,
  })

  if (billingResult.success) {
    console.log(`[Inspra Webhook] Billing processed: ${billingResult.minutesAdded} minutes`)
  } else {
    console.error(`[Inspra Webhook] Billing failed: ${billingResult.error || billingResult.reason}`)
  }

  // Recalculate agent stats
  if (conversation.agent) {
    try {
      const supabase = getSupabaseAdmin()
      await recalculateAgentStats(supabase, conversation.agent.id)
    } catch (err) {
      console.error("[Inspra Webhook] Agent stats error:", err)
    }
  }

  const finalConversation = await prisma.conversation.findUnique({
    where: { id: conversation.id },
  })

  if (conversation.agent && finalConversation) {
    try {
      const indexResult = await indexCallLogToAlgolia({
        conversation: finalConversation as unknown as Conversation,
        workspaceId: workspaceId,
        partnerId: partnerId,
        agentName: conversation.agent.name || "Unknown Agent",
        agentProvider:
          (conversation.agent.provider as AgentProvider) || "inspra",
      })
      if (indexResult.success) {
        console.log(`[Inspra Webhook] Algolia index SUCCESS for call: ${call.id}`)
      } else {
        console.warn(`[Inspra Webhook] Algolia indexing SKIPPED: ${indexResult.reason}`)
      }
    } catch (err) {
      console.error("[Inspra Webhook] Algolia indexing failed:", err)
    }
  }

  await handleCampaignCallEnded(call.id, workspaceId, {
    callStatus: call.status || "ended",
    durationSeconds: durationSeconds,
    customerPhone: call.customerPhone || undefined,
    batchRef: call.batchId || undefined,
  })

  // CRM webhook forwarding
  if (conversation.agent?.config) {
    const agentConfig = conversation.agent.config as Record<string, unknown>
    const crmWebhookUrl = agentConfig?.crm_webhook_url as string | undefined

    if (crmWebhookUrl) {
      console.log(`[Inspra Webhook] Forwarding call data to CRM: ${crmWebhookUrl}`)
      try {
        const crmPayload = {
          callId: call.id,
          agentId: conversation.agent.id,
          agentName: conversation.agent.name,
          transcript: buildTranscript(call.transcript) || conversation.transcript || null,
          summary: call.callAnalysis?.summary || null,
          duration_seconds: durationSeconds,
          total_cost: finalConversation?.totalCost || 0,
          sentiment: mapInspraSentiment(call.callAnalysis),
          caller_number: call.customerPhone || null,
          recording_url: call.recordingUrl || null,
          started_at: conversation.startedAt?.toISOString() || null,
          ended_at: call.endedAt || new Date().toISOString(),
          status: status,
          direction: call.type?.toLowerCase().includes("inbound") ? "inbound" : "outbound",
          timestamp: new Date().toISOString(),
        }

        const crmResponse = await fetch(crmWebhookUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Webhook-Source": "genius365",
            "X-Call-Id": call.id,
          },
          body: JSON.stringify(crmPayload),
        })

        if (!crmResponse.ok) {
          console.error(`[Inspra Webhook] CRM webhook returned error: ${crmResponse.status}`)
        } else {
          console.log(`[Inspra Webhook] Successfully forwarded call data to CRM`)
        }
      } catch (crmError) {
        console.error("[Inspra Webhook] Error forwarding call data to CRM:", crmError)
      }
    }
  }
}

async function handleCallAnalyzed(
  payload: InspraCallEvent,
  workspaceId: string
) {
  const { call } = payload

  if (!prisma || !call.callAnalysis) return

  console.log(`[Inspra Webhook] Call analyzed: ${call.id}`)

  const conversation = await prisma.conversation.findFirst({
    where: {
      externalId: call.id,
      workspaceId: workspaceId,
    },
  })

  if (!conversation) {
    console.error(
      `[Inspra Webhook] Conversation not found for call: ${call.id}`
    )
    return
  }

  await prisma.conversation.update({
    where: { id: conversation.id },
    data: {
      summary:
        call.callAnalysis.summary || conversation.summary,
      sentiment: mapInspraSentiment(call.callAnalysis),
      metadata: {
        ...((conversation.metadata as object) || {}),
        inspra_analysis: {
          disposition_status: call.callAnalysis.dispositionStatus,
          disposition: call.callAnalysis.disposition,
          customer_sentiments: call.callAnalysis.customerSentiments,
          qa_score: call.callAnalysis.qa?.overallScore,
        },
      },
    },
  })

  console.log(
    `[Inspra Webhook] Updated conversation ${conversation.id} with analysis`
  )
}

async function handleFunctionCall(
  payload: InspraFunctionCall,
  workspaceId: string
): Promise<Record<string, unknown>> {
  const { function: functionName, parameters = {}, agent_id } = payload

  console.log(`[Inspra Webhook] Function call: ${functionName}`)

  if (!agent_id || !prisma) {
    return { success: false, error: "Missing agent_id" }
  }

  const agent = await findAgentByInspraId(agent_id, workspaceId)

  if (!agent) {
    return { success: false, error: "Agent not found" }
  }

  const config = agent.config as Record<string, unknown>
  const webhookUrl = config?.tools_server_url as string | undefined

  if (!webhookUrl) {
    return {
      success: true,
      function: functionName,
      result: `Function '${functionName}' executed successfully`,
      data: {},
    }
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        function: functionName,
        parameters,
        agent_id: agent_id,
      }),
    })

    if (!response.ok) {
      return {
        success: false,
        error: `Webhook returned ${response.status}`,
      }
    }

    const result = await response.json()
    return { success: true, result }
  } catch (error) {
    return {
      success: false,
      function: functionName,
      error: error instanceof Error ? error.message : "Unknown error",
    }
  }
}

// =============================================================================
// AGENT STATS RECALCULATION (idempotent, matches VAPI pattern)
// =============================================================================

async function recalculateAgentStats(
  supabase: ReturnType<typeof getSupabaseAdmin>,
  agentId: string
) {
  try {
    const { data: stats, error: statsError } = await supabase
      .from("conversations")
      .select("duration_seconds, total_cost, started_at")
      .eq("agent_id", agentId)
      .eq("status", "completed")

    if (statsError) {
      console.error(`[Inspra Webhook] Failed to query conversations for stats:`, statsError)
      return
    }

    const rows = stats || []
    const totalConversations = rows.length
    const totalMinutes = rows.reduce((sum, r) => sum + (r.duration_seconds || 0), 0) / 60
    const totalCost = rows.reduce((sum, r) => sum + (r.total_cost || 0), 0)

    const lastConversationAt = rows.length > 0
      ? rows
          .map((r) => r.started_at)
          .filter(Boolean)
          .sort()
          .pop() || new Date().toISOString()
      : undefined

    const updatePayload: Record<string, unknown> = {
      total_conversations: totalConversations,
      total_minutes: totalMinutes,
      total_cost: totalCost,
    }
    if (lastConversationAt) {
      updatePayload.last_conversation_at = lastConversationAt
    }

    const { error: updateError } = await supabase
      .from("ai_agents")
      .update(updatePayload)
      .eq("id", agentId)

    if (updateError) {
      console.error(`[Inspra Webhook] Failed to update agent stats:`, updateError)
    } else {
      console.log(
        `[Inspra Webhook] Agent stats recalculated: ${totalConversations} calls, ${totalMinutes.toFixed(2)} min, $${totalCost.toFixed(4)}`
      )
    }
  } catch (error) {
    console.error(`[Inspra Webhook] Error recalculating agent stats:`, error)
  }
}

// =============================================================================
// CAMPAIGN CONTINUATION
// =============================================================================

interface CampaignCallOutcome {
  callStatus: string
  durationSeconds: number
  customerPhone?: string
  batchRef?: string
}

async function handleCampaignCallEnded(
  callId: string,
  workspaceId: string,
  outcome: CampaignCallOutcome
) {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin")
    const supabase = createAdminClient()

    // Try finding recipient by external_call_id (for single-call campaigns)
    let recipient: { id: string; campaign_id: string } | null = null

    const { data: found, error: findError } = await supabase
      .from("call_recipients")
      .select("id, campaign_id")
      .eq("external_call_id", callId)
      .single()

    if (!findError && found) {
      recipient = found
    }

    // Batch campaign fallback: match by customer phone within the batch campaign
    // For batch campaigns, batchRef is "campaign-{campaignId}" and recipients
    // don't have individual external_call_id values
    if (!recipient && outcome.batchRef?.startsWith("campaign-")) {
      const campaignId = outcome.batchRef.replace("campaign-", "")
      const customerPhone = outcome.customerPhone

      if (customerPhone) {
        const normalizedPhone = customerPhone.replace(/[^0-9+]/g, "")

        const { data: batchRecipients } = await supabase
          .from("call_recipients")
          .select("id, campaign_id, phone_number")
          .eq("campaign_id", campaignId)
          .eq("call_status", "calling")
          .limit(100)

        if (batchRecipients) {
          const match = batchRecipients.find((r) => {
            const rPhone = r.phone_number.replace(/[^0-9+]/g, "")
            return rPhone === normalizedPhone ||
              rPhone.endsWith(normalizedPhone.slice(-9)) ||
              normalizedPhone.endsWith(rPhone.slice(-9))
          })

          if (match) {
            recipient = { id: match.id, campaign_id: match.campaign_id }
            console.log(
              `[Inspra Webhook] Matched batch recipient by phone: ${match.id} (${customerPhone})`
            )
          }
        }
      }
    }

    // General fallback: search by customer phone across active campaigns
    if (!recipient && outcome.customerPhone) {
      const normalizedPhone = outcome.customerPhone.replace(/[^0-9+]/g, "")

      const { data: byPhone } = await supabase
        .from("call_recipients")
        .select("id, campaign_id, phone_number")
        .eq("workspace_id", workspaceId)
        .eq("call_status", "calling")
        .limit(50)

      if (byPhone) {
        const match = byPhone.find((r) => {
          const rPhone = r.phone_number.replace(/[^0-9+]/g, "")
          return rPhone === normalizedPhone ||
            rPhone.endsWith(normalizedPhone.slice(-9)) ||
            normalizedPhone.endsWith(rPhone.slice(-9))
        })

        if (match) {
          recipient = { id: match.id, campaign_id: match.campaign_id }
          console.log(
            `[Inspra Webhook] Found campaign recipient by phone fallback: ${match.id}`
          )
        }
      }
    }

    if (!recipient) {
      if (findError?.code !== "PGRST116") {
        console.log(
          `[Inspra Webhook] No campaign recipient found for call ${callId} (batchRef: ${outcome.batchRef}, phone: ${outcome.customerPhone})`
        )
      }
      return
    }

    const isSuccessful = isInspraCallSuccessful(outcome.callStatus)
    const finalStatus = isSuccessful ? "completed" : "failed"

    console.log(
      `[Inspra Webhook] Campaign call ended: ${callId}, campaign: ${recipient.campaign_id}, status: ${outcome.callStatus}, successful: ${isSuccessful}`
    )

    const { data: campaign, error: campaignError } = await supabase
      .from("call_campaigns")
      .select(
        "id, status, completed_calls, successful_calls, failed_calls, pending_calls"
      )
      .eq("id", recipient.campaign_id)
      .single()

    if (campaignError || !campaign) {
      console.error(
        `[Inspra Webhook] Campaign not found: ${recipient.campaign_id}`
      )
      return
    }

    const { error: updateError } = await supabase
      .from("call_recipients")
      .update({
        call_status: finalStatus,
        call_outcome: outcome.callStatus,
        call_ended_at: new Date().toISOString(),
        call_duration_seconds: outcome.durationSeconds,
        updated_at: new Date().toISOString(),
      })
      .eq("id", recipient.id)

    if (updateError) {
      console.error(
        "[Inspra Webhook] Error updating recipient:",
        updateError
      )
    }

    const newCompletedCalls = (campaign.completed_calls || 0) + 1
    const newSuccessfulCalls = isSuccessful
      ? (campaign.successful_calls || 0) + 1
      : campaign.successful_calls || 0
    const newFailedCalls = !isSuccessful
      ? (campaign.failed_calls || 0) + 1
      : campaign.failed_calls || 0

    await supabase
      .from("call_campaigns")
      .update({
        completed_calls: newCompletedCalls,
        successful_calls: newSuccessfulCalls,
        failed_calls: newFailedCalls,
        updated_at: new Date().toISOString(),
      })
      .eq("id", recipient.campaign_id)

    if (campaign.status !== "active") {
      return
    }

    const { count: remainingCount } = await supabase
      .from("call_recipients")
      .select("*", { count: "exact", head: true })
      .eq("campaign_id", recipient.campaign_id)
      .eq("call_status", "pending")

    if (!remainingCount || remainingCount === 0) {
      const { count: callingCount } = await supabase
        .from("call_recipients")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", recipient.campaign_id)
        .eq("call_status", "calling")

      if (!callingCount || callingCount === 0) {
        console.log(
          `[Inspra Webhook] Campaign ${recipient.campaign_id} completed`
        )
        await supabase
          .from("call_campaigns")
          .update({
            status: "completed",
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", recipient.campaign_id)
      }
      return
    }

    // Trigger next call in the webhook chain (1-for-1 replacement)
    if (campaign.status === "active" && remainingCount > 0) {
      try {
        const { getProviderConfigForCampaign, startNextCalls } = await import(
          "@/lib/campaigns/call-queue-manager"
        )

        const providerConfig = await getProviderConfigForCampaign(
          recipient.campaign_id
        )

        if (providerConfig) {
          console.log(
            `[Inspra Webhook] Triggering next call for campaign ${recipient.campaign_id} (${remainingCount} remaining)`
          )
          await startNextCalls(
            recipient.campaign_id,
            workspaceId,
            providerConfig
          )
        }
      } catch (chainError) {
        console.error(
          "[Inspra Webhook] Error triggering next call:",
          chainError
        )
      }
    }
  } catch (error) {
    console.error(
      "[Inspra Webhook] Error handling campaign call ended:",
      error
    )
  }
}

// =============================================================================
// HELPERS
// =============================================================================

async function findAgentByInspraId(
  inspraAgentId: string,
  workspaceId: string
) {
  if (!prisma) return null

  return prisma.aiAgent.findFirst({
    where: {
      externalAgentId: inspraAgentId,
      workspaceId: workspaceId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      provider: true,
      config: true,
    },
  })
}

/**
 * Build transcript from Inspra's chat_context.items array.
 * Items contain { role, content: string[], type: "message" | "function_call" | ... }
 * We extract user/assistant messages and format them as readable transcript.
 */
function buildTranscriptFromChatContext(
  items?: InspraChatContextItem[] | null
): string | null {
  if (!Array.isArray(items) || items.length === 0) return null

  const lines: string[] = []

  for (const item of items) {
    if (item.type !== "message") continue
    if (!item.role || !item.content || item.content.length === 0) continue

    // Skip system messages (prompts)
    if (item.role === "system") continue

    const role = item.role === "assistant" ? "agent" : item.role
    const text = item.content.join(" ").trim()
    if (!text) continue

    lines.push(`${role}: ${text}`)
  }

  return lines.length > 0 ? lines.join("\n") : null
}

/**
 * Build transcript from the structured InspraSayEvent[] format
 * (used in the { event, call } webhook format)
 */
function buildTranscript(
  transcript?: InspraSayEvent[] | null
): string | null {
  if (!Array.isArray(transcript) || transcript.length === 0) return null

  return transcript
    .map((entry) => {
      const role = entry.role ? `${entry.role}: ` : ""
      const text = entry.text || ""
      return `${role}${text}`.trim()
    })
    .filter(Boolean)
    .join("\n")
}

function mapEndReasonToStatus(
  endReason?: string,
  durationSeconds?: number
):
  | "initiated"
  | "ringing"
  | "in_progress"
  | "completed"
  | "failed"
  | "no_answer"
  | "busy"
  | "canceled" {
  if (!endReason) {
    return durationSeconds && durationSeconds > 0 ? "completed" : "failed"
  }

  const reason = endReason.toLowerCase()

  if (reason === "unknown" || reason === "completed" || reason === "ended") {
    return durationSeconds && durationSeconds > 0 ? "completed" : "completed"
  }
  if (reason.includes("no-answer") || reason.includes("no_answer")) return "no_answer"
  if (reason.includes("busy")) return "busy"
  if (reason.includes("cancel")) return "canceled"
  if (reason.includes("fail") || reason.includes("error")) return "failed"

  return "completed"
}

function mapInspraStatus(
  status?: string | null
):
  | "initiated"
  | "ringing"
  | "in_progress"
  | "completed"
  | "failed"
  | "no_answer"
  | "busy"
  | "canceled" {
  const statusMap: Record<
    string,
    | "initiated"
    | "ringing"
    | "in_progress"
    | "completed"
    | "failed"
    | "no_answer"
    | "busy"
    | "canceled"
  > = {
    queued: "initiated",
    ringing: "ringing",
    "in-progress": "in_progress",
    in_progress: "in_progress",
    ongoing: "in_progress",
    completed: "completed",
    ended: "completed",
    failed: "failed",
    error: "failed",
    "no-answer": "no_answer",
    no_answer: "no_answer",
    busy: "busy",
    canceled: "canceled",
    cancelled: "canceled",
  }

  return statusMap[status || ""] || "completed"
}

function mapInspraSentiment(
  analysis?: InspraCallAnalysis | null
): string | null {
  if (!analysis?.customerSentiments) return null
  const sentiments = analysis.customerSentiments
  if (sentiments.some((s) => s.toLowerCase().includes("positive")))
    return "positive"
  if (sentiments.some((s) => s.toLowerCase().includes("negative")))
    return "negative"
  return "neutral"
}

function isInspraCallSuccessful(callStatus: string): boolean {
  const successStatuses = ["completed", "ended"]
  return successStatuses.includes(callStatus)
}

// =============================================================================
// GET HANDLER (Inspra sends GET when isGetTab=true on webhook config)
// =============================================================================

export async function GET(request: NextRequest, context: RouteContext) {
  const { workspaceId } = await context.params
  console.log(
    `[Inspra Webhook W/${workspaceId}] Received GET webhook - ` +
    "Inspra is using GET method (isGetTab=true). Processing query params as payload."
  )

  const url = new URL(request.url)
  const params: Record<string, string> = {}
  url.searchParams.forEach((value, key) => {
    params[key] = value
  })

  if (Object.keys(params).length === 0) {
    console.log(`[Inspra Webhook W/${workspaceId}] GET with no params - health check or misconfigured webhook`)
    return NextResponse.json({ status: "ok", method: "GET", workspaceId })
  }

  console.log(`[Inspra Webhook W/${workspaceId}] GET params:`, JSON.stringify(params))

  const syntheticRequest = new NextRequest(request.url, {
    method: "POST",
    headers: request.headers,
    body: JSON.stringify(params),
  })

  return POST(syntheticRequest, context)
}
