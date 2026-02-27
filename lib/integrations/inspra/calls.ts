/**
 * Inspra Calls API
 * Handles outbound call creation, call log retrieval, polling, and conversation mapping.
 */

import type { ConversationInsertData } from "@/lib/integrations/retell/calls"
import type {
  InspraCallCreate,
  InspraCallResponse,
  InspraCallLog,
  InspraCallLogResponse,
  InspraCallLogListResponse,
} from "./types"

// ============================================================================
// CONFIGURATION
// ============================================================================

const INSPRA_BASE_URL =
  process.env.INSPRA_API_BASE_URL || "https://api.inspra.ai"

// ============================================================================
// TYPES
// ============================================================================

export interface InspraOutboundCallParams {
  apiKey: string
  agentId: string
  cli: string
  phone: string
  variables?: Record<string, unknown> | null
  batchRef?: string
}

export interface InspraOutboundCallResponse {
  success: boolean
  data?: {
    id: string
    agentId: string
    phoneNumber: string
    customerPhone: string
    status: string
    createdAt: string
    cost: number
  }
  error?: string
}

export interface InspraGetCallResponse {
  success: boolean
  data?: InspraCallLog
  error?: string
}

export interface InspraListCallsResponse {
  success: boolean
  data?: InspraCallLog[]
  error?: string
}

// ============================================================================
// PHONE NUMBER UTILITIES
// ============================================================================

function normalizeToE164(phoneNumber: string): string {
  const cleaned = phoneNumber.replace(/[\s\-\(\)\.]/g, "")
  if (cleaned.startsWith("+")) return cleaned
  if (cleaned.startsWith("00")) return "+" + cleaned.slice(2)
  return "+" + cleaned
}

// ============================================================================
// CREATE OUTBOUND CALL
// ============================================================================

export async function createInspraOutboundCall(
  params: InspraOutboundCallParams
): Promise<InspraOutboundCallResponse> {
  const { apiKey, agentId, cli, phone, variables, batchRef } = params

  const normalizedPhone = normalizeToE164(phone)
  const normalizedCli = normalizeToE164(cli)

  try {
    console.log("[InspraCalls] Creating outbound call:", {
      agentId,
      cli: normalizedCli,
      phone: normalizedPhone,
    })

    const payload: InspraCallCreate = {
      agentId,
      cli: normalizedCli,
      phone: normalizedPhone,
    }

    if (variables) {
      payload.variables = variables
    }
    if (batchRef) {
      payload.batchRef = batchRef
    }

    const response = await fetch(`${INSPRA_BASE_URL}/call`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const errorText = await response.text()
      let errorData: Record<string, unknown> = {}
      try {
        errorData = JSON.parse(errorText)
      } catch {
        errorData = { message: errorText || `HTTP ${response.status}` }
      }
      console.error(
        "[InspraCalls] Create outbound call error:",
        response.status,
        errorData
      )
      return {
        success: false,
        error:
          (errorData.message as string) ||
          (errorData.detail as string) ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const rawResponseText = await response.text()
    console.log("[InspraCalls] Raw API response:", rawResponseText)

    let result: InspraCallResponse
    try {
      result = JSON.parse(rawResponseText)
    } catch {
      console.error("[InspraCalls] Failed to parse response as JSON")
      return {
        success: false,
        error: `Invalid JSON response from Inspra: ${rawResponseText.slice(0, 200)}`,
      }
    }

    if (!result.success) {
      console.error("[InspraCalls] Inspra returned success=false:", result)
      return {
        success: false,
        error: "Inspra API returned success=false",
      }
    }

    console.log("[InspraCalls] Outbound call created successfully:", {
      id: result.data.id,
      status: result.data.status,
      inspraPhone: result.data.phoneNumber,
      customerPhone: result.data.customer?.number,
      agentId: result.data.agentId,
      createdAt: result.data.createdAt,
    })

    return {
      success: true,
      data: {
        id: result.data.id || `inspra-${Date.now()}`,
        agentId: result.data.agentId,
        phoneNumber: result.data.phoneNumber,
        customerPhone: result.data.customer?.number || params.phone,
        status: result.data.status || "queued",
        createdAt: result.data.createdAt,
        cost: result.data.cost || 0,
      },
    }
  } catch (error) {
    console.error("[InspraCalls] Create outbound call exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error creating outbound call",
    }
  }
}

// ============================================================================
// GET CALL DETAILS
// ============================================================================

export async function getInspraCallDetails(params: {
  apiKey: string
  callId: string
}): Promise<InspraGetCallResponse> {
  const { apiKey, callId } = params

  try {
    console.log("[InspraCalls] Fetching call details:", callId)

    const response = await fetch(`${INSPRA_BASE_URL}/call/${callId}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorText = await response.text()
      let errorData: Record<string, unknown> = {}
      try {
        errorData = JSON.parse(errorText)
      } catch {
        errorData = { message: errorText || `HTTP ${response.status}` }
      }
      console.error(
        "[InspraCalls] Get call error:",
        response.status,
        errorData
      )
      return {
        success: false,
        error:
          (errorData.message as string) ||
          `Inspra API error: ${response.status}`,
      }
    }

    const result: InspraCallLogResponse = await response.json()
    if (!result.success) {
      return { success: false, error: "Inspra API returned success=false" }
    }

    console.log("[InspraCalls] Call details retrieved:", {
      callId: result.data.id,
      status: result.data.status,
      duration: result.data.duration,
      hasTranscript: !!result.data.transcript,
    })

    return { success: true, data: result.data }
  } catch (error) {
    console.error("[InspraCalls] Get call exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error fetching call details",
    }
  }
}

// ============================================================================
// LIST CALLS
// ============================================================================

export interface InspraListCallsParams {
  apiKey: string
  agentId?: string
  limit?: number
}

export async function listInspraCalls(
  params: InspraListCallsParams
): Promise<InspraListCallsResponse> {
  const { apiKey, agentId, limit = 100 } = params

  try {
    const queryParams = new URLSearchParams()
    queryParams.set("limit", limit.toString())
    if (agentId) {
      queryParams.set("agentId", agentId)
    }

    const response = await fetch(
      `${INSPRA_BASE_URL}/call?${queryParams.toString()}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      }
    )

    if (!response.ok) {
      const errorText = await response.text()
      let errorData: Record<string, unknown> = {}
      try {
        errorData = JSON.parse(errorText)
      } catch {
        errorData = { message: errorText || `HTTP ${response.status}` }
      }
      console.error(
        "[InspraCalls] List calls error:",
        response.status,
        errorData
      )
      return {
        success: false,
        error:
          (errorData.message as string) ||
          `Inspra API error: ${response.status}`,
      }
    }

    const result: InspraCallLogListResponse = await response.json()
    console.log("[InspraCalls] Listed", result.data?.length || 0, "calls")

    return { success: true, data: result.data }
  } catch (error) {
    console.error("[InspraCalls] List calls exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error listing calls",
    }
  }
}

// ============================================================================
// POLL FOR CALL COMPLETION
// ============================================================================

export async function pollInspraCallUntilReady(params: {
  apiKey: string
  callId: string
  maxAttempts?: number
  delayMs?: number
}): Promise<InspraGetCallResponse> {
  const { apiKey, callId, maxAttempts = 10, delayMs = 2000 } = params

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    console.log(
      `[InspraCalls] Poll attempt ${attempt}/${maxAttempts} for call:`,
      callId
    )

    const result = await getInspraCallDetails({ apiKey, callId })

    if (!result.success) {
      if (attempt < maxAttempts) {
        await sleep(delayMs)
        continue
      }
      return result
    }

    const call = result.data!

    const terminalStatuses = ["completed", "ended", "failed", "error", "no-answer"]
    if (terminalStatuses.includes(call.status || "")) {
      if (call.transcript !== undefined || call.duration !== undefined) {
        console.log(
          "[InspraCalls] Call data ready after",
          attempt,
          "attempts"
        )
        return result
      }
    }

    if (attempt < maxAttempts) {
      await sleep(delayMs)
    }
  }

  console.warn("[InspraCalls] Max attempts reached, returning partial data")
  return await getInspraCallDetails({ apiKey, callId })
}

// ============================================================================
// MAPPER: Inspra CallLog → Conversation DB Record
// ============================================================================

export function mapInspraCallToConversation(
  call: InspraCallLog,
  workspaceId: string,
  agentId: string
): ConversationInsertData {
  const statusMap: Record<string, ConversationInsertData["status"]> = {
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

  const status = statusMap[call.status || ""] || "completed"

  const durationSeconds = call.duration || 0

  // Build transcript from transcript array
  const transcriptText = (() => {
    if (Array.isArray(call.transcript) && call.transcript.length > 0) {
      return call.transcript
        .map((entry) => {
          const role = entry.role ? `${entry.role}: ` : ""
          const text = entry.text || ""
          return `${role}${text}`.trim()
        })
        .filter(Boolean)
        .join("\n")
    }
    return null
  })()

  const sentiment = (() => {
    if (!call.callAnalysis?.customerSentiments) return null
    const sentiments = call.callAnalysis.customerSentiments
    if (sentiments.some((s) => s.toLowerCase().includes("positive")))
      return "positive"
    if (sentiments.some((s) => s.toLowerCase().includes("negative")))
      return "negative"
    return "neutral"
  })()

  const direction: "inbound" | "outbound" =
    call.type?.toLowerCase().includes("inbound") ? "inbound" : "outbound"

  return {
    external_id: call.id || "",
    workspace_id: workspaceId,
    agent_id: agentId,
    direction,
    status,
    duration_seconds: durationSeconds,
    total_cost: 0,
    cost_breakdown: {},
    transcript: transcriptText,
    recording_url: call.recordingUrl || null,
    started_at: call.connectedAt || call.createdAt || null,
    ended_at: call.endedAt || null,
    phone_number: call.customerPhone || null,
    caller_name: null,
    sentiment,
    summary: call.callAnalysis?.summary || null,
    metadata: {
      provider: "inspra",
      call_type: call.type,
      inspra_phone: call.inspraPhone,
      batch_id: call.batchId,
      disposition_status: call.callAnalysis?.dispositionStatus,
      disposition: call.callAnalysis?.disposition,
      qa_score: call.callAnalysis?.qa?.overallScore,
      inspra_variables: call.variables,
      inspra_metadata: call.metadata,
    },
  }
}

// ============================================================================
// HELPERS
// ============================================================================

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
