/**
 * Campaign Provider - Multi-Provider Outbound Calling
 *
 * Supports VAPI, Retell, and Inspra for campaign batch operations.
 * - VAPI: Uses our custom batch engine (no native batch API)
 * - Retell: State-based campaign control
 * - Inspra: Uses native batch API (POST /batch, /batch/terminate, etc.)
 */

import {
  startVapiBatch,
  type VapiBatchConfig,
  type VapiBatchCallItem,
  type VapiBatchResult,
} from "./vapi/batch-calls"
import {
  isWithinBusinessHours,
  getNextBusinessHourWindow,
} from "@/lib/campaigns/business-hours"
import { createClient } from "@supabase/supabase-js"

import type { BusinessHoursConfig } from "@/types/database.types"

// ============================================================================
// SUPABASE CLIENT FOR STATUS CHECKS
// ============================================================================

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Missing Supabase environment variables")
  }

  return createClient(supabaseUrl, supabaseServiceKey)
}

/**
 * Create a callback that checks if the campaign should continue processing
 * This enables cancel support during batch execution.
 * 
 * "ready" and "active" both allow continuation (ready = initial state before status update)
 */
function createCampaignStatusChecker(campaignId: string) {
  return async (): Promise<{ continue: boolean; reason?: string }> => {
    try {
      const adminClient = getSupabaseAdmin()
      const { data: campaign, error } = await adminClient
        .from("call_campaigns")
        .select("status")
        .eq("id", campaignId)
        .single()

      if (error || !campaign) {
        console.warn(`[CampaignProvider] Could not check campaign status: ${error?.message}`)
        return { continue: true } // Continue on error to avoid blocking
      }

      switch (campaign.status) {
        case "active":
        case "ready": // Allow "ready" - status is updated after batch starts
          return { continue: true }
        case "cancelled":
          return { continue: false, reason: "Campaign was cancelled" }
        case "completed":
          return { continue: false, reason: "Campaign already completed" }
        default:
          // For any other status, continue to avoid blocking
          console.warn(`[CampaignProvider] Unexpected status: ${campaign.status}, continuing...`)
          return { continue: true }
      }
    } catch (err) {
      console.warn(`[CampaignProvider] Error checking campaign status:`, err)
      return { continue: true } // Continue on error
    }
  }
}

// ============================================================================
// TYPES
// ============================================================================

export type CampaignProvider = "vapi" | "retell" | "inspra"

export interface CampaignProviderConfig {
  // VAPI config (required)
  vapi?: {
    apiKey: string
    phoneNumberId: string  // VAPI phone number ID for outbound calls
  }
}

export interface CampaignBatchResult {
  success: boolean
  provider: CampaignProvider
  error?: string
  batchRef?: string
  recipientCount?: number
  // VAPI-specific results
  vapiResults?: VapiBatchResult
  // Fallback fields (for backward compatibility with multi-provider)
  fallbackUsed?: boolean
  primaryError?: string
}

export interface CampaignTestCallResult {
  success: boolean
  provider: CampaignProvider
  error?: string
  // Fallback fields (for backward compatibility with multi-provider)
  fallbackUsed?: boolean
  primaryError?: string
}

// Re-export types from inspra client for backward compatibility
export interface CampaignData {
  id: string
  workspace_id: string
  agent: {
    external_agent_id: string
    external_phone_number?: string | null
    assigned_phone_number_id?: string | null
  }
  cli: string // Resolved caller ID
  schedule_type: string
  scheduled_start_at?: string | null
  scheduled_expires_at?: string | null
  business_hours_config?: BusinessHoursConfig | null
  timezone: string
}

export interface RecipientData {
  id?: string  // Database ID for tracking call results
  phone_number: string
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  company?: string | null
  reason_for_call?: string | null
  address_line_1?: string | null
  address_line_2?: string | null
  suburb?: string | null
  state?: string | null
  post_code?: string | null
  country?: string | null
}

// ============================================================================
// BATCH OPERATIONS
// ============================================================================

/**
 * Start a campaign batch using VAPI
 * 
 * @param campaign - Campaign data
 * @param recipients - List of recipients
 * @param vapiConfig - VAPI configuration (required)
 * @param options - Additional options
 */
export async function startCampaignBatch(
  campaign: CampaignData,
  recipients: RecipientData[],
  vapiConfig: CampaignProviderConfig["vapi"],
  options: { startNow?: boolean } = {}
): Promise<CampaignBatchResult> {
  const { startNow = false } = options
  const batchRef = `campaign-${campaign.id}`
  
  console.log(`[CampaignProvider] Starting batch: ${batchRef}`)
  console.log(`[CampaignProvider] Recipients: ${recipients.length}`)
  console.log(`[CampaignProvider] VAPI config available: ${!!vapiConfig?.apiKey}`)
  
  // =========================================================================
  // VAPI ONLY
  // =========================================================================
  
  if (!vapiConfig?.apiKey) {
    return {
      success: false,
      provider: "vapi",
      error: "VAPI configuration is required. Please configure VAPI integration.",
      batchRef,
    }
  }

  if (!vapiConfig.phoneNumberId) {
    return {
      success: false,
      provider: "vapi",
      error: "VAPI phone number ID is required for outbound calls.",
      batchRef,
    }
  }
  
  console.log(`[CampaignProvider] Using VAPI for campaign`)
  return executeVapiBatch(campaign, recipients, vapiConfig, startNow)
}

/**
 * Execute batch via VAPI
 */
async function executeVapiBatch(
  campaign: CampaignData,
  recipients: RecipientData[],
  vapiConfig: NonNullable<CampaignProviderConfig["vapi"]>,
  startNow: boolean
): Promise<CampaignBatchResult> {
  const batchRef = `campaign-${campaign.id}`
  
  // Check if we should start now based on schedule
  if (!startNow && campaign.schedule_type === "scheduled" && campaign.scheduled_start_at) {
    const scheduledTime = new Date(campaign.scheduled_start_at)
    if (scheduledTime > new Date()) {
      console.log(`[CampaignProvider] VAPI batch scheduled for: ${campaign.scheduled_start_at}`)
      return {
        success: true,
        provider: "vapi",
        batchRef,
        recipientCount: recipients.length,
        // Note: Actual scheduling would need a cron job or scheduled task
        // For now, we return success and expect the cron to pick it up
      }
    }
  }
  
  // Build VAPI batch config
  // Note: delayBetweenCallsMs is no longer used - we now process in parallel chunks
  const vapiBatchConfig: VapiBatchConfig = {
    apiKey: vapiConfig.apiKey,
    assistantId: campaign.agent.external_agent_id,
    phoneNumberId: vapiConfig.phoneNumberId,
    workspaceId: campaign.workspace_id,
    campaignId: campaign.id,
    batchRef,
    businessHoursConfig: campaign.business_hours_config,
    timezone: campaign.timezone,
    // Skip business hours check when user explicitly clicks "Start Now"
    skipBusinessHoursCheck: startNow,
    // Enable cancel support - checks campaign status between chunks
    shouldContinue: createCampaignStatusChecker(campaign.id),
  }
  
  // Convert recipients to VAPI format
  // Use actual recipient ID from database for tracking, fallback to index-based ID
  const callList: VapiBatchCallItem[] = recipients.map((r, index) => ({
    phone: r.phone_number,
    recipientId: r.id || `${batchRef}-${index}`,
    variables: {
      FIRST_NAME: r.first_name || "",
      LAST_NAME: r.last_name || "",
      EMAIL: r.email || "",
      COMPANY_NAME: r.company || "",
      REASON_FOR_CALL: r.reason_for_call || "",
      ADDRESS: r.address_line_1 || "",
      ADDRESS_LINE_2: r.address_line_2 || "",
      CITY: r.suburb || "",
      STATE: r.state || "",
      POST_CODE: r.post_code || "",
      COUNTRY: r.country || "",
    },
  }))
  
  // Execute batch
  const result = await startVapiBatch(vapiBatchConfig, callList)
  
  return {
    success: result.success,
    provider: "vapi",
    error: result.error,
    batchRef,
    recipientCount: recipients.length,
    vapiResults: result,
  }
}

// ============================================================================
// TERMINATE/CANCEL OPERATION
// ============================================================================

/**
 * Terminate a campaign batch.
 *
 * Provider behaviour:
 * - VAPI / Retell: State-based – setting campaign status to "cancelled" in DB
 *   prevents further calls from being started.
 * - Inspra: Calls native batch terminate API to remove queued calls, then
 *   also updates local DB state.
 */
export async function terminateCampaignBatch(
  workspaceId: string,
  agentId: string,
  campaignId: string,
  vapiConfig?: CampaignProviderConfig["vapi"]
): Promise<CampaignBatchResult> {
  const batchRef = `campaign-${campaignId}`
  const adminClient = getSupabaseAdmin()

  // Determine provider from agent
  const { data: agentData } = await adminClient
    .from("ai_agents")
    .select("provider")
    .eq("external_agent_id", agentId)
    .eq("workspace_id", workspaceId)
    .single()

  const provider = (agentData?.provider as string) || "vapi"

  if (provider === "inspra") {
    return terminateInspraCampaign(workspaceId, agentId, campaignId, batchRef)
  }

  // VAPI / Retell: state-based terminate
  console.log(`[CampaignProvider] ${provider} terminate (state-based): ${batchRef}`)

  return {
    success: true,
    provider: "vapi",
    batchRef,
  }
}

/**
 * Terminate an Inspra campaign using the native batch terminate API.
 */
async function terminateInspraCampaign(
  workspaceId: string,
  agentId: string,
  campaignId: string,
  batchRef: string,
): Promise<CampaignBatchResult> {
  const adminClient = getSupabaseAdmin()

  console.log(`[CampaignProvider] Inspra terminate: ${batchRef}`)

  // Get stored batch ref from campaign metadata
  const { data: campaign } = await adminClient
    .from("call_campaigns")
    .select("metadata")
    .eq("id", campaignId)
    .single()

  const metadata = campaign?.metadata as Record<string, unknown> | null
  const inspraBatchRef = (metadata?.inspra_batch_ref as string) || batchRef

  // Resolve Inspra API key
  const { data: workspace } = await adminClient
    .from("workspaces")
    .select("partner_id")
    .eq("id", workspaceId)
    .single()

  if (!workspace?.partner_id) {
    return { success: false, provider: "vapi", batchRef, error: "Workspace not found" }
  }

  const { data: assignment } = await adminClient
    .from("workspace_integration_assignments")
    .select(`
      partner_integration:partner_integrations (api_keys, is_active)
    `)
    .eq("workspace_id", workspaceId)
    .eq("provider", "inspra")
    .single()

  let apiKey: string | null = null
  if (assignment?.partner_integration) {
    const pi = assignment.partner_integration as any
    if (pi.is_active) apiKey = pi.api_keys?.default_secret_key
  }

  if (!apiKey) {
    const { data: defaultInt } = await adminClient
      .from("partner_integrations")
      .select("api_keys, is_active")
      .eq("partner_id", workspace.partner_id)
      .eq("provider", "inspra")
      .eq("is_default", true)
      .eq("is_active", true)
      .single()

    if (defaultInt?.is_active) {
      apiKey = (defaultInt.api_keys as any)?.default_secret_key
    }
  }

  if (!apiKey) {
    console.warn("[CampaignProvider] No Inspra API key for terminate, falling back to state-based")
    return { success: true, provider: "vapi", batchRef }
  }

  try {
    const { terminateInspraBatch } = await import("./inspra/batch-calls")

    const result = await terminateInspraBatch({
      apiKey,
      agentId,
      batchRef: inspraBatchRef,
    })

    if (!result.success) {
      console.warn(`[CampaignProvider] Inspra terminate API failed: ${result.error}, continuing with state-based`)
    } else {
      console.log("[CampaignProvider] Inspra batch terminated via API")
    }

    return { success: true, provider: "vapi", batchRef }
  } catch (error) {
    console.error("[CampaignProvider] Inspra terminate exception:", error)
    return { success: true, provider: "vapi", batchRef }
  }
}

// ============================================================================
// TEST CALL OPERATION
// ============================================================================

/**
 * Make a test call via VAPI
 */
export async function makeTestCall(
  campaign: CampaignData,
  phoneNumber: string,
  variables: Record<string, string>,
  vapiConfig?: CampaignProviderConfig["vapi"]
): Promise<CampaignTestCallResult> {
  if (!vapiConfig?.apiKey) {
    return {
      success: false,
      provider: "vapi",
      error: "VAPI configuration is required for test calls",
    }
  }

  if (!vapiConfig.phoneNumberId) {
    return {
      success: false,
      provider: "vapi",
      error: "VAPI phone number ID is required for outbound calls",
    }
  }
  
  console.log(`[CampaignProvider] Test call via VAPI to: ${phoneNumber}`)
  
  const { createOutboundCall } = await import("./vapi/calls")
  
  const result = await createOutboundCall({
    apiKey: vapiConfig.apiKey,
    assistantId: campaign.agent.external_agent_id,
    phoneNumberId: vapiConfig.phoneNumberId,
    customerNumber: phoneNumber,
    customerName: `${variables.FIRST_NAME || ""} ${variables.LAST_NAME || ""}`.trim() || undefined,
  })
  
  return {
    success: result.success,
    provider: "vapi",
    error: result.error,
  }
}

// ============================================================================
// UTILITY EXPORTS
// ============================================================================

export {
  isWithinBusinessHours,
  getNextBusinessHourWindow,
}

/**
 * Convert business hours config to block rules format
 * (Kept for backward compatibility, but no longer used with VAPI-only)
 */
export function convertBusinessHoursToBlockRules(config: BusinessHoursConfig | null | undefined): string[] {
  if (!config || !config.enabled) {
    return []
  }

  const DAY_MAP: Record<string, string> = {
    monday: "Mon",
    tuesday: "Tue",
    wednesday: "Wed",
    thursday: "Thu",
    friday: "Fri",
    saturday: "Sat",
    sunday: "Sun",
  }

  const DAY_ORDER = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
  const blockRules: string[] = []

  for (const day of DAY_ORDER) {
    const slots = config.schedule[day as keyof typeof config.schedule] || []
    const dayAbbrev = DAY_MAP[day]

    if (slots.length === 0) {
      blockRules.push(`${dayAbbrev}|0000-2359`)
    } else {
      const sortedSlots = [...slots].sort((a, b) => a.start.localeCompare(b.start))

      const firstSlot = sortedSlots[0]
      if (firstSlot && firstSlot.start !== "00:00") {
        const startTime = firstSlot.start.replace(":", "")
        blockRules.push(`${dayAbbrev}|0000-${startTime}`)
      }

      for (let i = 0; i < sortedSlots.length - 1; i++) {
        const currentSlot = sortedSlots[i]
        const nextSlot = sortedSlots[i + 1]
        if (currentSlot && nextSlot) {
          const currentEnd = currentSlot.end.replace(":", "")
          const nextStart = nextSlot.start.replace(":", "")
          if (currentEnd !== nextStart) {
            blockRules.push(`${dayAbbrev}|${currentEnd}-${nextStart}`)
          }
        }
      }

      const lastSlot = sortedSlots[sortedSlots.length - 1]
      if (lastSlot && lastSlot.end !== "24:00" && lastSlot.end !== "23:59") {
        const endTime = lastSlot.end.replace(":", "")
        blockRules.push(`${dayAbbrev}|${endTime}-2359`)
      }
    }
  }

  return blockRules
}
