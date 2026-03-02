/**
 * Call Queue Manager
 * 
 * A scalable, webhook-driven approach to managing campaign calls.
 * 
 * KEY INSIGHT: VAPI's concurrency limit counts ACTIVE calls (ringing + in-progress),
 * not API requests. This means we need to:
 * 
 * 1. Queue all calls in the database
 * 2. Start only a few calls at a time (respecting concurrency)
 * 3. When a call ENDS (via webhook), automatically start the next queued call
 * 
 * This creates a self-regulating flow that never exceeds concurrency limits
 * and doesn't require long-running serverless functions.
 * 
 * Flow:
 * ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
 * │ Start       │────▶│ Queue all   │────▶│ Start first │
 * │ Campaign    │     │ recipients  │     │ N calls     │
 * └─────────────┘     └─────────────┘     └─────────────┘
 *                                                │
 *                     ┌──────────────────────────┘
 *                     ▼
 *              ┌─────────────┐
 *              │ Call ends   │◀─────────┐
 *              │ (webhook)   │          │
 *              └─────────────┘          │
 *                     │                 │
 *                     ▼                 │
 *              ┌─────────────┐          │
 *              │ Start next  │──────────┘
 *              │ queued call │
 *              └─────────────┘
 */

import { createAdminClient } from "@/lib/supabase/admin"
import { createOutboundCall, type AssistantOverrides } from "@/lib/integrations/vapi/calls"
import { createRetellOutboundCall } from "@/lib/integrations/retell/calls"
import { format } from "date-fns"
// @ts-ignore - date-fns-tz doesn't have proper type declarations
import { toZonedTime, format as formatTz } from "date-fns-tz"
import type { BusinessHoursSchedule } from "@/types/database.types"

// ============================================================================
// CONFIGURATION
// ============================================================================

/**
 * STRICT MODE: Only start 1 call at a time when triggered by webhook
 * This prevents overwhelming VAPI's concurrency limit
 * 
 * Why? VAPI's remainingConcurrentCalls is unreliable and often returns -1
 * even when there are free slots. By starting only 1 call per webhook,
 * we ensure a 1-for-1 replacement that never exceeds actual capacity.
 */
const CALLS_TO_START_ON_WEBHOOK = 1

/**
 * Initial calls to start when campaign begins
 * This is the "seed" that gets the webhook chain going
 */
const INITIAL_CONCURRENT_CALLS = 3

/**
 * Maximum concurrent active calls per campaign (used for initial start only)
 */
const MAX_CONCURRENT_CALLS_PER_CAMPAIGN = 3

/**
 * Maximum concurrent active calls across all campaigns (account-wide)
 */
const MAX_CONCURRENT_CALLS_TOTAL = 5

/**
 * Delay between starting calls in a batch (ms)
 */
const DELAY_BETWEEN_CALLS_MS = 500

/**
 * How long to wait before considering a "calling" status as stale (minutes)
 */
const STALE_CALL_THRESHOLD_MINUTES = 10

/**
 * Cooldown period after hitting concurrency limit (ms)
 */
const CONCURRENCY_COOLDOWN_MS = 10000 // Increased to 10 seconds

/**
 * Maximum retries for concurrency limit before giving up on a webhook trigger
 */
const MAX_CONCURRENCY_RETRIES = 3

/**
 * Delay between concurrency retries (ms)
 */
const RETRY_DELAY_MS = 2000

// In-memory cooldown tracking (per campaign)
const campaignCooldowns: Map<string, number> = new Map()

// Track if this is an initial start vs webhook trigger
const isInitialStart: Map<string, boolean> = new Map()

// ============================================================================
// TYPES
// ============================================================================

export interface QueuedCall {
  recipientId: string
  campaignId: string
  workspaceId: string
  phone: string
  firstName?: string
  lastName?: string
  email?: string
  company?: string
  /** Custom variables from CSV import (key-value pairs) */
  customVariables?: Record<string, unknown>
}

export interface VapiConfig {
  provider: "vapi"
  apiKey: string
  assistantId: string
  phoneNumberId: string
  /** Agent's system prompt template (with {{variable}} placeholders) */
  systemPromptTemplate?: string
  /** Agent's model provider (e.g., "openai") */
  modelProvider?: string
  /** Agent's model name (e.g., "gpt-4") */
  modelName?: string
  /** Agent's phone number (for {{AGENT_PHONE}} variable) */
  agentPhoneNumber?: string
  /** Workspace timezone (for {{CURRENT_DATE_TIME}} variable) */
  timezone?: string
}

export interface RetellConfig {
  provider: "retell"
  apiKey: string
  agentId: string
  fromNumber: string
  /** Dynamic variables for the LLM (Retell-specific) */
  retellLlmDynamicVariables?: Record<string, unknown>
  /** Workspace timezone (for {{CURRENT_DATE_TIME}} variable) */
  timezone?: string
}

export interface InspraConfig {
  provider: "inspra"
  apiKey: string
  agentId: string
  fromNumber: string
  timezone?: string
  /** Workspace ID for constructing webhook callback URL */
  workspaceId?: string
  /** Stored batchRef when using native batch API */
  batchRef?: string
  /** Business hours config for native batch API */
  businessHoursConfig?: import("@/types/database.types").BusinessHoursConfig | null
}

/** Provider-agnostic config for campaign calls */
export type ProviderConfig = VapiConfig | RetellConfig | InspraConfig

export interface StartCallsResult {
  started: number
  failed: number
  remaining: number
  errors: string[]
  concurrencyHit?: boolean // True if we stopped due to VAPI concurrency limit
}

// ============================================================================
// CORE FUNCTIONS
// ============================================================================

/**
 * Get the count of currently active calls for a campaign
 * Active = "calling" status that isn't stale
 */
export async function getActiveCampaignCallCount(campaignId: string): Promise<number> {
  const adminClient = createAdminClient()
  
  // Calculate stale threshold
  const staleThreshold = new Date(Date.now() - STALE_CALL_THRESHOLD_MINUTES * 60 * 1000).toISOString()
  
  const { count, error } = await adminClient
    .from("call_recipients")
    .select("*", { count: "exact", head: true })
    .eq("campaign_id", campaignId)
    .eq("call_status", "calling")
    .gt("call_started_at", staleThreshold)
  
  if (error) {
    console.error("[CallQueue] Error getting active call count:", error)
    return 0
  }
  
  return count || 0
}

/**
 * Get the count of currently active calls across ALL campaigns in a workspace
 */
export async function getActiveWorkspaceCallCount(workspaceId: string): Promise<number> {
  const adminClient = createAdminClient()
  
  const staleThreshold = new Date(Date.now() - STALE_CALL_THRESHOLD_MINUTES * 60 * 1000).toISOString()
  
  const { count, error } = await adminClient
    .from("call_recipients")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("call_status", "calling")
    .gt("call_started_at", staleThreshold)
  
  if (error) {
    console.error("[CallQueue] Error getting workspace call count:", error)
    return 0
  }
  
  return count || 0
}

/**
 * Get the next batch of pending recipients to call
 */
export async function getNextPendingRecipients(
  campaignId: string,
  limit: number
): Promise<QueuedCall[]> {
  const adminClient = createAdminClient()
  
  const { data, error } = await adminClient
    .from("call_recipients")
    .select(`
      id,
      campaign_id,
      workspace_id,
      phone_number,
      first_name,
      last_name,
      email,
      company,
      custom_variables
    `)
    .eq("campaign_id", campaignId)
    .eq("call_status", "pending")
    .order("created_at", { ascending: true })
    .limit(limit)
  
  if (error) {
    console.error("[CallQueue] Error fetching pending recipients:", error)
    return []
  }
  
  return (data || []).map(r => ({
    recipientId: r.id,
    campaignId: r.campaign_id,
    workspaceId: r.workspace_id,
    phone: r.phone_number,
    firstName: r.first_name || undefined,
    lastName: r.last_name || undefined,
    email: r.email || undefined,
    company: r.company || undefined,
    customVariables: (r.custom_variables as Record<string, unknown>) || undefined,
  }))
}

/**
 * Calculate how many new calls we can start for a campaign
 */
export async function calculateAvailableSlots(
  campaignId: string,
  workspaceId: string
): Promise<number> {
  const [campaignActive, workspaceActive] = await Promise.all([
    getActiveCampaignCallCount(campaignId),
    getActiveWorkspaceCallCount(workspaceId),
  ])
  
  // Calculate available slots based on both limits
  const campaignSlots = MAX_CONCURRENT_CALLS_PER_CAMPAIGN - campaignActive
  const workspaceSlots = MAX_CONCURRENT_CALLS_TOTAL - workspaceActive
  
  // Return the minimum of both (most restrictive)
  return Math.max(0, Math.min(campaignSlots, workspaceSlots))
}

/**
 * Check if an error is TRANSIENT and should be retried
 * 
 * Transient errors include:
 * - Concurrency limit (VAPI returns 429 or "Over Concurrency Limit")
 * - Server errors (5xx - 500, 502, 503, 522, etc.)
 * - Timeout errors
 * - Network errors
 */
function isTransientError(error: string | undefined): boolean {
  if (!error) return false
  const lowerError = error.toLowerCase()
  
  // Concurrency/rate limit errors
  if (lowerError.includes("concurrency") || 
      lowerError.includes("rate limit") || 
      lowerError.includes("too many requests") ||
      lowerError.includes("429")) {
    return true
  }
  
  // Server errors (5xx) - these are VAPI-side issues, should retry
  if (lowerError.includes("500") ||
      lowerError.includes("502") ||
      lowerError.includes("503") ||
      lowerError.includes("504") ||
      lowerError.includes("522") || // Cloudflare connection timeout
      lowerError.includes("server error") ||
      lowerError.includes("internal error")) {
    return true
  }
  
  // Timeout/network errors
  if (lowerError.includes("timeout") ||
      lowerError.includes("timed out") ||
      lowerError.includes("network") ||
      lowerError.includes("econnrefused") ||
      lowerError.includes("econnreset") ||
      lowerError.includes("fetch failed")) {
    return true
  }
  
  return false
}

// Legacy alias for backwards compatibility
function isConcurrencyLimitError(error: string | undefined): boolean {
  return isTransientError(error)
}

/**
 * Context for variable substitution (runtime values not available from recipient data)
 */
interface SubstitutionContext {
  /** Agent's phone number (for {{AGENT_PHONE}}) */
  agentPhoneNumber?: string
  /** Workspace timezone (for {{CURRENT_DATE_TIME}}) - defaults to Australia/Melbourne */
  timezone?: string
}

/**
 * Format current date/time in the workspace timezone
 */
function formatCurrentDateTime(timezone: string = "Australia/Melbourne"): string {
  try {
    const now = new Date()
    const zonedTime = toZonedTime(now, timezone)
    return formatTz(zonedTime, "d MMM yyyy, HH:mm", { timeZone: timezone })
  } catch {
    // Fallback to UTC if timezone is invalid
    return format(new Date(), "d MMM yyyy, HH:mm")
  }
}

/**
 * Substitute dynamic variables in a system prompt template.
 * 
 * Variables are in the format {{variable_name}} and are replaced with values
 * from the recipient's data (first_name, last_name, email, company, custom_variables).
 * 
 * System variables:
 * - {{CURRENT_DATE_TIME}} - Current date/time in workspace timezone
 * - {{CUSTOMER_PHONE}} - Customer/lead phone number (the person being called)
 * - {{AGENT_PHONE}} - Agent's assigned phone number
 * 
 * @param template - The system prompt template with {{variable}} placeholders
 * @param call - The recipient data containing variable values
 * @param context - Additional context for system variables
 * @returns The substituted system prompt
 */
function substituteVariables(
  template: string, 
  call: QueuedCall,
  context: SubstitutionContext = {}
): string {
  if (!template) return template
  
  // Build a map of all available variables (standard + custom)
  const variables: Record<string, string> = {
    // Standard variables (includes runtime context and recipient data)
    CURRENT_DATE_TIME: formatCurrentDateTime(context.timezone),
    CUSTOMER_PHONE: call.phone || "",
    AGENT_PHONE: context.agentPhoneNumber || "",
    first_name: call.firstName || "",
    last_name: call.lastName || "",
    email: call.email || "",
    company: call.company || "",
    // Backwards-compatible aliases
    phone_number: call.phone || "", // Legacy alias for CUSTOMER_PHONE
    // Full name convenience variable
    full_name: [call.firstName, call.lastName].filter(Boolean).join(" ") || "",
  }
  
  // Add custom variables from CSV import
  if (call.customVariables) {
    for (const [key, value] of Object.entries(call.customVariables)) {
      // Convert value to string, handling various types
      if (value !== null && value !== undefined) {
        variables[key.toLowerCase()] = String(value)
      }
    }
  }
  
  // Replace all {{variable_name}} patterns
  // Use case-insensitive matching so both {{CUSTOMER_PHONE}} and {{customer_phone}} work
  let result = template
  
  for (const [key, value] of Object.entries(variables)) {
    const pattern = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "gi")
    result = result.replace(pattern, value)
  }
  
  // Log substitution for debugging
  const substitutionCount = (template.match(/\{\{[^}]+\}\}/g) || []).length
  const remainingPlaceholders = (result.match(/\{\{[^}]+\}\}/g) || []).length
  
  if (substitutionCount > 0) {
    console.log(`[CallQueue] Variable substitution: ${substitutionCount} placeholders found, ${substitutionCount - remainingPlaceholders} replaced, ${remainingPlaceholders} remaining`)
    if (remainingPlaceholders > 0) {
      const remaining = result.match(/\{\{[^}]+\}\}/g) || []
      console.log(`[CallQueue] Unsubstituted placeholders: ${remaining.join(", ")}`)
    }
  }
  
  return result
}

/**
 * Start a single call via VAPI and update recipient status
 */
async function startSingleCallVapi(
  call: QueuedCall,
  vapiConfig: VapiConfig
): Promise<{ success: boolean; callId?: string; error?: string; shouldRetry?: boolean }> {
  const adminClient = createAdminClient()
  const now = new Date().toISOString()
  
  // Build assistant overrides if we have a system prompt template
  let assistantOverrides: { model?: { systemPrompt?: string; provider?: string; model?: string } } | undefined
  
  if (vapiConfig.systemPromptTemplate) {
    const substitutedPrompt = substituteVariables(vapiConfig.systemPromptTemplate, call, {
      agentPhoneNumber: vapiConfig.agentPhoneNumber,
      timezone: vapiConfig.timezone,
    })
    
    if (substitutedPrompt) {
      assistantOverrides = {
        model: {
          systemPrompt: substitutedPrompt,
          ...(vapiConfig.modelProvider && { provider: vapiConfig.modelProvider }),
          ...(vapiConfig.modelName && { model: vapiConfig.modelName }),
        },
      }
      console.log(`[CallQueue] Using assistantOverrides with substituted system prompt (${substitutedPrompt.length} chars)`)
    }
  }
  
  const result = await createOutboundCall({
    apiKey: vapiConfig.apiKey,
    assistantId: vapiConfig.assistantId,
    phoneNumberId: vapiConfig.phoneNumberId,
    customerNumber: call.phone,
    customerName: [call.firstName, call.lastName].filter(Boolean).join(" ") || undefined,
    assistantOverrides,
  })
  
  if (!result.success || !result.data) {
    const errorMsg = result.error || "Failed to create VAPI call"
    console.error(`[CallQueue] VAPI call creation FAILED for ${call.phone}: ${errorMsg}`)
    return { success: false, error: errorMsg, shouldRetry: isTransientError(errorMsg) }
  }
  
  // Update recipient with call ID and "calling" status
  await adminClient
    .from("call_recipients")
    .update({
      call_status: "calling",
      external_call_id: result.data.id,
      call_started_at: now,
      attempts: 1,
      last_attempt_at: now,
      updated_at: now,
    })
    .eq("id", call.recipientId)
  
  console.log(`[CallQueue] VAPI call STARTED for ${call.phone}: callId=${result.data.id}`)
  return { success: true, callId: result.data.id }
}

/**
 * Start a single call via Retell and update recipient status
 */
async function startSingleCallRetell(
  call: QueuedCall,
  retellConfig: RetellConfig
): Promise<{ success: boolean; callId?: string; error?: string; shouldRetry?: boolean }> {
  const adminClient = createAdminClient()
  const now = new Date().toISOString()
  
  // Build dynamic variables for Retell LLM (standard + custom variables)
  const dynamicVariables: Record<string, unknown> = {
    // Standard variables (runtime context + recipient data)
    CURRENT_DATE_TIME: formatCurrentDateTime(retellConfig.timezone),
    CUSTOMER_PHONE: call.phone || "",
    AGENT_PHONE: retellConfig.fromNumber || "",
    first_name: call.firstName || "",
    last_name: call.lastName || "",
    email: call.email || "",
    company: call.company || "",
    phone_number: call.phone || "", // Legacy alias for CUSTOMER_PHONE
    full_name: [call.firstName, call.lastName].filter(Boolean).join(" ") || "",
    ...(call.customVariables || {}),
  }
  
  const result = await createRetellOutboundCall({
    apiKey: retellConfig.apiKey,
    toNumber: call.phone,
    fromNumber: retellConfig.fromNumber,
    overrideAgentId: retellConfig.agentId,
    metadata: {
      campaign_recipient_id: call.recipientId,
      campaign_id: call.campaignId,
      workspace_id: call.workspaceId,
    },
    retellLlmDynamicVariables: dynamicVariables,
  })
  
  if (!result.success || !result.data) {
    const errorMsg = result.error || "Failed to create Retell call"
    console.error(`[CallQueue] Retell call creation FAILED for ${call.phone}: ${errorMsg}`)
    return { success: false, error: errorMsg, shouldRetry: isTransientError(errorMsg) }
  }
  
  // Update recipient with call ID and "calling" status
  await adminClient
    .from("call_recipients")
    .update({
      call_status: "calling",
      external_call_id: result.data.call_id,
      call_started_at: now,
      attempts: 1,
      last_attempt_at: now,
      updated_at: now,
    })
    .eq("id", call.recipientId)
  
  console.log(`[CallQueue] Retell call STARTED for ${call.phone}: callId=${result.data.call_id}`)
  return { success: true, callId: result.data.call_id }
}

async function startSingleCallInspra(
  call: QueuedCall,
  config: InspraConfig
): Promise<{ success: boolean; callId?: string; error?: string; shouldRetry?: boolean }> {
  const adminClient = createAdminClient()
  const now = new Date().toISOString()

  const { createInspraOutboundCall } = await import("@/lib/integrations/inspra/calls")

  const variables: Record<string, unknown> = {
    CURRENT_DATE_TIME: formatCurrentDateTime(config.timezone),
    CUSTOMER_PHONE: call.phone || "",
    FIRST_NAME: call.firstName || "",
    LAST_NAME: call.lastName || "",
    EMAIL: call.email || "",
    COMPANY_NAME: call.company || "",
    ...(call.customVariables || {}),
  }

  const result = await createInspraOutboundCall({
    apiKey: config.apiKey,
    agentId: config.agentId,
    cli: config.fromNumber,
    phone: call.phone,
    variables,
  })

  if (!result.success || !result.data) {
    const errorMsg = result.error || "Failed to create Inspra call"
    console.error(`[CallQueue] Inspra call creation FAILED for ${call.phone}: ${errorMsg}`)
    return { success: false, error: errorMsg, shouldRetry: isTransientError(errorMsg) }
  }

  const inspraCallId = result.data.id

  await adminClient
    .from("call_recipients")
    .update({
      call_status: "calling",
      external_call_id: inspraCallId,
      call_started_at: now,
      attempts: 1,
      last_attempt_at: now,
      updated_at: now,
    })
    .eq("id", call.recipientId)

  console.log(`[CallQueue] Inspra call STARTED for ${call.phone}: callId=${inspraCallId}`)
  return { success: true, callId: inspraCallId }
}

/**
 * Start a single call and update recipient status
 * 
 * IMPORTANT: This function uses atomic "claim" logic to prevent race conditions.
 * When multiple webhook triggers happen simultaneously, only ONE process can
 * successfully claim a recipient for calling.
 */
async function startSingleCall(
  call: QueuedCall,
  config: ProviderConfig
): Promise<{ success: boolean; callId?: string; error?: string; shouldRetry?: boolean }> {
  const adminClient = createAdminClient()
  const now = new Date().toISOString()
  
  try {
    // ATOMIC CLAIM: First, try to claim this recipient by setting status to "processing"
    const { data: claimed, error: claimError } = await adminClient
      .from("call_recipients")
      .update({
        call_status: "processing",
        updated_at: now,
      })
      .eq("id", call.recipientId)
      .eq("call_status", "pending")
      .select("id")
      .single()
    
    if (claimError || !claimed) {
      console.log(`[CallQueue] Recipient ${call.recipientId} already claimed by another process - skipping`)
      return { success: false, error: "Already claimed", shouldRetry: false }
    }
    
    console.log(`[CallQueue] Starting ${config.provider} call for ${call.phone} (recipient: ${call.recipientId})`)
    
    // Route to the appropriate provider
    let result: { success: boolean; callId?: string; error?: string; shouldRetry?: boolean }
    
    if (config.provider === "retell") {
      result = await startSingleCallRetell(call, config as RetellConfig)
    } else if (config.provider === "inspra") {
      result = await startSingleCallInspra(call, config as InspraConfig)
    } else {
      result = await startSingleCallVapi(call, config as VapiConfig)
    }
    
    // Handle errors
    if (!result.success) {
      if (result.shouldRetry) {
        console.log(`[CallQueue] Transient error for ${call.phone} - reverting to pending for retry: ${result.error}`)
        await adminClient
          .from("call_recipients")
          .update({
            call_status: "pending",
            last_error: result.error,
            updated_at: now,
          })
          .eq("id", call.recipientId)
        return result
      }
      
      // Permanent error - mark as failed
      console.log(`[CallQueue] Permanent error for ${call.phone} - marking as failed: ${result.error}`)
      await adminClient
        .from("call_recipients")
        .update({
          call_status: "failed",
          last_error: result.error,
          attempts: 1,
          last_attempt_at: now,
          updated_at: now,
        })
        .eq("id", call.recipientId)
      return result
    }
    
    return result
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error"
    
    await adminClient
      .from("call_recipients")
      .update({
        call_status: "failed",
        last_error: errorMessage,
        attempts: 1,
        last_attempt_at: now,
        updated_at: now,
      })
      .eq("id", call.recipientId)
    
    return { success: false, error: errorMessage }
  }
}

// ============================================================================
// INSPRA NATIVE BATCH API
// ============================================================================

/**
 * Start an Inspra campaign using the native batch API (POST /batch).
 *
 * Inspra handles concurrency, retries, and business hours server-side.
 * We submit the full call list, then let Inspra manage execution.
 * Webhooks update individual recipient statuses as calls complete.
 */
export async function startInspraBatchCampaign(
  campaignId: string,
  workspaceId: string,
  config: InspraConfig
): Promise<StartCallsResult> {
  const adminClient = createAdminClient()
  const { createInspraBatch } = await import("@/lib/integrations/inspra/batch-calls")

  console.log(`[CallQueue:InspraBatch] Starting batch for campaign=${campaignId}`)

  // Get ALL pending recipients
  const { data: recipients, error: fetchError } = await adminClient
    .from("call_recipients")
    .select(`
      id, campaign_id, workspace_id, phone_number,
      first_name, last_name, email, company, custom_variables
    `)
    .eq("campaign_id", campaignId)
    .eq("call_status", "pending")
    .order("created_at", { ascending: true })

  if (fetchError || !recipients || recipients.length === 0) {
    console.error("[CallQueue:InspraBatch] No pending recipients:", fetchError?.message)
    return { started: 0, failed: 0, remaining: 0, errors: ["No pending recipients"] }
  }

  console.log(`[CallQueue:InspraBatch] Found ${recipients.length} pending recipients`)

  const batchRef = `campaign-${campaignId}`

  // Build call list with per-recipient variables
  const callList = recipients.map((r) => {
    const variables: Record<string, unknown> = {
      CURRENT_DATE_TIME: formatCurrentDateTime(config.timezone),
      CUSTOMER_PHONE: r.phone_number || "",
      FIRST_NAME: r.first_name || "",
      LAST_NAME: r.last_name || "",
      EMAIL: r.email || "",
      COMPANY_NAME: r.company || "",
      ...(r.custom_variables as Record<string, unknown> || {}),
    }
    return { phone: r.phone_number, variables }
  })

  // Convert business hours config to Inspra format
  let businessHours: Array<{ day: string; timeStart: string; timeEnd: string; isActive: boolean }> | null = null
  if (config.businessHoursConfig?.enabled && config.businessHoursConfig?.schedule) {
    businessHours = convertScheduleToInspraBusinessHours(config.businessHoursConfig.schedule)
  }

  // Construct webhook callback URL so Inspra sends call-completion events back to us
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://genius365.vercel.app").replace(/\/$/, "")
  const callbackBaseUrl = config.workspaceId
    ? `${appUrl}/api/webhooks/w/${config.workspaceId}/inspra`
    : `${appUrl}/api/webhooks/inspra`

  console.log(`[CallQueue:InspraBatch] Webhook callback URL: ${callbackBaseUrl}`)

  const batchResult = await createInspraBatch({
    apiKey: config.apiKey,
    agentId: config.agentId,
    cli: config.fromNumber,
    callList,
    batchRef,
    businessHours,
    baseUrl: callbackBaseUrl,
  })

  if (!batchResult.success || !batchResult.data) {
    console.error("[CallQueue:InspraBatch] Batch creation failed:", batchResult.error)
    return {
      started: 0,
      failed: 0,
      remaining: recipients.length,
      errors: [batchResult.error || "Failed to create Inspra batch"],
    }
  }

  console.log("[CallQueue:InspraBatch] Batch created:", {
    batchRef: batchResult.data.batchRef,
    totalCalls: batchResult.data.totalCalls,
    status: batchResult.data.status,
  })

  // Mark all recipients as "calling" with the batchRef as external_call_id
  // We use batchRef prefix + recipient phone as external_call_id
  // so webhooks can match them back
  const now = new Date().toISOString()

  for (const recipient of recipients) {
    await adminClient
      .from("call_recipients")
      .update({
        call_status: "calling",
        call_started_at: now,
        attempts: 1,
        last_attempt_at: now,
        updated_at: now,
      })
      .eq("id", recipient.id)
  }

  // Store batchRef in campaign metadata for terminate/pause/resume
  await adminClient
    .from("call_campaigns")
    .update({
      metadata: {
        inspra_batch_ref: batchResult.data.batchRef,
        inspra_batch_id: batchResult.data.id,
        batch_created_at: now,
        total_batch_calls: batchResult.data.totalCalls,
      },
      updated_at: now,
    })
    .eq("id", campaignId)

  return {
    started: recipients.length,
    failed: 0,
    remaining: 0,
    errors: [],
  }
}

/**
 * Convert our business hours schedule format to Inspra's BusinessHour format.
 */
function convertScheduleToInspraBusinessHours(
  schedule: BusinessHoursSchedule
): Array<{ day: string; timeStart: string; timeEnd: string; isActive: boolean }> {
  const dayNameMap: Record<string, string> = {
    monday: "Monday",
    tuesday: "Tuesday",
    wednesday: "Wednesday",
    thursday: "Thursday",
    friday: "Friday",
    saturday: "Saturday",
    sunday: "Sunday",
  }

  const result: Array<{ day: string; timeStart: string; timeEnd: string; isActive: boolean }> = []

  for (const [dayKey, slots] of Object.entries(schedule)) {
    const dayName = dayNameMap[dayKey.toLowerCase()]
    if (!dayName) continue

    const slotsArray = slots as any[]
    if (!slotsArray || slotsArray.length === 0) {
      result.push({ day: dayName, timeStart: "00:00", timeEnd: "00:00", isActive: false })
    } else {
      for (const slot of slotsArray) {
        result.push({
          day: dayName,
          timeStart: slot.start,
          timeEnd: slot.end,
          isActive: true,
        })
      }
    }
  }

  return result
}

/**
 * Start the next call(s) for a campaign - WEBHOOK TRIGGERED VERSION
 * 
 * STRICT MODE: Only starts 1 call per invocation (1-for-1 replacement)
 * This prevents overwhelming provider concurrency limits.
 * 
 * Supports both VAPI and Retell providers.
 * 
 * The flow:
 * 1. Campaign starts → Initial batch of 3 calls
 * 2. Call ends → Webhook triggers → Start 1 new call (replacement)
 * 3. Repeat until all recipients processed
 */
export async function startNextCalls(
  campaignId: string,
  workspaceId: string,
  config: ProviderConfig,
  options?: { isInitialStart?: boolean }
): Promise<StartCallsResult> {
  const adminClient = createAdminClient()
  const errors: string[] = []
  const isInitial = options?.isInitialStart || false

  // NOTE: Inspra's native batch API (POST /batch) is available via
  // startInspraBatchCampaign() but currently unreliable — batches stay
  // "queued" without triggering calls or webhooks (likely timezone /
  // businessHours issues on Inspra's side).  Individual calls via
  // POST /call are proven to work and trigger agent-level webhooks, so
  // Inspra campaigns use the same queue-based flow as VAPI / Retell.
  
  // Determine how many calls to start
  const callsToStart = isInitial ? INITIAL_CONCURRENT_CALLS : CALLS_TO_START_ON_WEBHOOK
  
  console.log(`[CallQueue] startNextCalls: campaign=${campaignId}, provider=${config.provider}, isInitial=${isInitial}, targetCalls=${callsToStart}`)
  
  // Check cooldown - if we recently hit concurrency limit, wait
  // BUT only for webhook triggers, not initial starts
  if (!isInitial) {
    const cooldownUntil = campaignCooldowns.get(campaignId)
    if (cooldownUntil && Date.now() < cooldownUntil) {
      const remainingMs = cooldownUntil - Date.now()
      console.log(`[CallQueue] Campaign ${campaignId} is in cooldown for ${remainingMs}ms - skipping`)
      
      // Get pending count for the return value
      const { count: pendingCount } = await adminClient
        .from("call_recipients")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", campaignId)
        .eq("call_status", "pending")
      
      return {
        started: 0,
        failed: 0,
        remaining: pendingCount || 0,
        errors: [`In cooldown for ${Math.ceil(remainingMs / 1000)}s after concurrency limit`],
        concurrencyHit: true,
      }
    }
  }
  
  // Log provider-specific config
  if (config.provider === "retell") {
    console.log(`[CallQueue] Retell config: agentId=${(config as RetellConfig).agentId}, fromNumber=${(config as RetellConfig).fromNumber}`)
  } else if (config.provider === "inspra") {
    console.log(`[CallQueue] Inspra config: agentId=${(config as InspraConfig).agentId}, cli=${(config as InspraConfig).fromNumber}`)
  } else {
    console.log(`[CallQueue] VAPI config: assistantId=${(config as VapiConfig).assistantId}, phoneNumberId=${(config as VapiConfig).phoneNumberId}`)
  }
  
  // Check if campaign is still active
  const { data: campaign } = await adminClient
    .from("call_campaigns")
    .select("status")
    .eq("id", campaignId)
    .single()
  
  if (!campaign || campaign.status !== "active") {
    console.log(`[CallQueue] Campaign ${campaignId} is not active (status: ${campaign?.status})`)
    return {
      started: 0,
      failed: 0,
      remaining: 0,
      errors: ["Campaign is not active"],
    }
  }
  
  // For initial start, check available slots
  // For webhook triggers, we always try to start 1 call (1-for-1 replacement)
  let actualCallsToStart = callsToStart
  
  if (isInitial) {
    const availableSlots = await calculateAvailableSlots(campaignId, workspaceId)
    console.log(`[CallQueue] Initial start: ${availableSlots} slots available`)
    actualCallsToStart = Math.min(callsToStart, availableSlots)
    
    if (actualCallsToStart <= 0) {
      const { count: pendingCount } = await adminClient
        .from("call_recipients")
        .select("*", { count: "exact", head: true })
        .eq("campaign_id", campaignId)
        .eq("call_status", "pending")
      
      return {
        started: 0,
        failed: 0,
        remaining: pendingCount || 0,
        errors: ["No slots available for initial start"],
      }
    }
  } else {
    console.log(`[CallQueue] Webhook trigger: attempting to start ${actualCallsToStart} call(s)`)
  }
  
  // Get next batch of pending recipients
  const pendingCalls = await getNextPendingRecipients(campaignId, actualCallsToStart)
  
  if (pendingCalls.length === 0) {
    // No more pending calls - check if campaign should be completed
    const { count: callingCount } = await adminClient
      .from("call_recipients")
      .select("*", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .eq("call_status", "calling")
    
    if (callingCount === 0) {
      // No pending and no calling = campaign complete
      await adminClient
        .from("call_campaigns")
        .update({
          status: "completed",
          completed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", campaignId)
      
      console.log(`[CallQueue] Campaign ${campaignId} completed - no more recipients`)
    }
    
    return {
      started: 0,
      failed: 0,
      remaining: 0,
      errors: [],
    }
  }
  
  // Start calls sequentially with retries for webhook triggers
  let started = 0
  let failed = 0
  let concurrencyHit = false
  
  for (const call of pendingCalls) {
    let callStarted = false
    let retries = 0
    
    // For webhook triggers (1 call), retry a few times if we hit concurrency
    const maxRetries = isInitial ? 0 : MAX_CONCURRENCY_RETRIES
    
    while (!callStarted && retries <= maxRetries) {
      if (retries > 0) {
        console.log(`[CallQueue] Retry ${retries}/${maxRetries} for ${call.phone} after ${RETRY_DELAY_MS}ms`)
        await sleep(RETRY_DELAY_MS)
      }
      
      const result = await startSingleCall(call, config)
      
      if (result.success) {
        started++
        callStarted = true
        // Clear any existing cooldown since we successfully started a call
        campaignCooldowns.delete(campaignId)
      } else if (result.shouldRetry) {
        retries++
        if (retries > maxRetries) {
          // Exhausted retries - go into cooldown
          console.log(`[CallQueue] Exhausted ${maxRetries} retries for ${call.phone} - entering cooldown`)
          concurrencyHit = true
          campaignCooldowns.set(campaignId, Date.now() + CONCURRENCY_COOLDOWN_MS)
          errors.push(`${call.phone}: ${result.error} (will retry after ${CONCURRENCY_COOLDOWN_MS/1000}s cooldown)`)
        }
      } else {
        // Actual failure (not concurrency) - mark as failed and move on
        failed++
        callStarted = true // Don't retry, just move to next call
        if (result.error) {
          errors.push(`${call.phone}: ${result.error}`)
        }
      }
    }
    
    // If we hit concurrency limit on any call, stop the batch
    if (concurrencyHit) {
      break
    }
    
    // Small delay between calls (only for initial batch with multiple calls)
    if (pendingCalls.indexOf(call) < pendingCalls.length - 1) {
      await sleep(DELAY_BETWEEN_CALLS_MS)
    }
  }
  
  // Log result
  if (concurrencyHit) {
    console.log(`[CallQueue] Campaign ${campaignId}: concurrency limit after retries, ${started} started`)
  }
  
  // Get remaining count
  const { count: remainingCount } = await adminClient
    .from("call_recipients")
    .select("*", { count: "exact", head: true })
    .eq("campaign_id", campaignId)
    .eq("call_status", "pending")
  
  // Update campaign stats - only count actual failures, not concurrency-limited retries
  if (failed > 0) {
    await adminClient.rpc("increment_campaign_stats", {
      p_campaign_id: campaignId,
      p_completed: 0,
      p_successful: 0,
      p_failed: failed,
    })
  }
  
  console.log(`[CallQueue] Campaign ${campaignId}: started ${started}, failed ${failed}, remaining ${remainingCount || 0}${concurrencyHit ? ' (concurrency limit hit)' : ''}`)
  
  return {
    started,
    failed,
    remaining: remainingCount || 0,
    errors,
    concurrencyHit, // New field to indicate if we stopped due to concurrency
  }
}

/**
 * Called when a call ends (from webhook)
 * This triggers the next call to start
 */
export async function onCallEnded(
  campaignId: string,
  workspaceId: string,
  config: ProviderConfig
): Promise<void> {
  // Start next calls (will respect concurrency limits)
  await startNextCalls(campaignId, workspaceId, config)
}

/**
 * Get VAPI config for a campaign
 */
export async function getVapiConfigForCampaign(
  campaignId: string
): Promise<VapiConfig | null> {
  const adminClient = createAdminClient()
  
  console.log(`[CallQueue] Getting VAPI config for campaign: ${campaignId}`)
  
  // Get campaign with agent (including config for system prompt)
  const { data: campaign, error: campaignError } = await adminClient
    .from("call_campaigns")
    .select(`
      workspace_id,
      agent:ai_agents!agent_id(
        external_agent_id,
        assigned_phone_number_id,
        config,
        model_provider
      )
    `)
    .eq("id", campaignId)
    .single()
  
  if (campaignError) {
    console.error(`[CallQueue] Error fetching campaign: ${campaignError.message}`)
    return null
  }
  
  if (!campaign?.agent) {
    console.error(`[CallQueue] Campaign ${campaignId} has no agent`)
    return null
  }
  
  const agent = campaign.agent as any
  const agentConfig = agent.config as Record<string, unknown> | null
  
  // Get workspace's VAPI integration and settings (including timezone)
  const { data: workspace } = await adminClient
    .from("workspaces")
    .select("partner_id, settings")
    .eq("id", campaign.workspace_id)
    .single()
  
  if (!workspace?.partner_id) {
    return null
  }
  
  // Extract workspace timezone (defaults to Australia/Melbourne)
  const workspaceSettings = workspace.settings as { timezone?: string } | null
  const timezone = workspaceSettings?.timezone || "Australia/Melbourne"
  
  // Get VAPI integration config
  const { data: assignment } = await adminClient
    .from("workspace_integration_assignments")
    .select(`
      partner_integration:partner_integrations (
        api_keys,
        config,
        is_active
      )
    `)
    .eq("workspace_id", campaign.workspace_id)
    .eq("provider", "vapi")
    .single()
  
  if (!assignment?.partner_integration) {
    return null
  }
  
  const integration = assignment.partner_integration as any
  if (!integration.is_active) {
    return null
  }
  
  const apiKeys = integration.api_keys as any
  const config = integration.config || {}
  
  if (!apiKeys?.default_secret_key) {
    return null
  }
  
  // Get phone number ID and the actual phone number for AGENT_PHONE variable
  let phoneNumberId = config.shared_outbound_phone_number_id
  let agentPhoneNumber: string | undefined
  
  if (!phoneNumberId && agent.assigned_phone_number_id) {
    const { data: phoneNumber } = await adminClient
      .from("phone_numbers")
      .select("external_id, phone_number")
      .eq("id", agent.assigned_phone_number_id)
      .single()
    
    phoneNumberId = phoneNumber?.external_id
    agentPhoneNumber = phoneNumber?.phone_number || undefined
  } else if (phoneNumberId) {
    // Try to get the actual phone number string from shared_outbound_phone_number_id
    const { data: sharedPhone } = await adminClient
      .from("phone_numbers")
      .select("phone_number")
      .eq("external_id", phoneNumberId)
      .single()
    
    agentPhoneNumber = sharedPhone?.phone_number || undefined
  }
  
  if (!phoneNumberId) {
    console.error(`[CallQueue] No phone number ID found for campaign ${campaignId}`)
    return null
  }
  
  // Extract system prompt and model settings from agent config
  const systemPromptTemplate = agentConfig?.system_prompt as string | undefined
  const modelSettings = agentConfig?.model_settings as { model?: string } | undefined
  const modelProvider = agent.model_provider || "openai"
  const modelName = modelSettings?.model || "gpt-4"
  
  console.log(`[CallQueue] VAPI config resolved: assistantId=${agent.external_agent_id}, phoneNumberId=${phoneNumberId}, hasSystemPrompt=${!!systemPromptTemplate}, timezone=${timezone}`)
  
  return {
    provider: "vapi",
    apiKey: apiKeys.default_secret_key,
    assistantId: agent.external_agent_id,
    phoneNumberId,
    // Include system prompt template for variable substitution
    systemPromptTemplate,
    modelProvider,
    modelName,
    // System variable context
    agentPhoneNumber,
    timezone,
  }
}

/**
 * Get Retell config for a campaign
 */
export async function getRetellConfigForCampaign(
  campaignId: string
): Promise<RetellConfig | null> {
  const adminClient = createAdminClient()
  
  console.log(`[CallQueue] Getting Retell config for campaign: ${campaignId}`)
  
  // Get campaign with agent
  const { data: campaign, error: campaignError } = await adminClient
    .from("call_campaigns")
    .select(`
      workspace_id,
      agent:ai_agents!agent_id(
        external_agent_id,
        assigned_phone_number_id,
        config
      )
    `)
    .eq("id", campaignId)
    .single()
  
  if (campaignError) {
    console.error(`[CallQueue] Error fetching campaign: ${campaignError.message}`)
    return null
  }
  
  if (!campaign?.agent) {
    console.error(`[CallQueue] Campaign ${campaignId} has no agent`)
    return null
  }
  
  const agent = campaign.agent as any
  
  // Get workspace's partner_id and settings (including timezone)
  const { data: workspace } = await adminClient
    .from("workspaces")
    .select("partner_id, settings")
    .eq("id", campaign.workspace_id)
    .single()
  
  if (!workspace?.partner_id) {
    return null
  }
  
  // Extract workspace timezone (defaults to Australia/Melbourne)
  const workspaceSettings = workspace.settings as { timezone?: string } | null
  const timezone = workspaceSettings?.timezone || "Australia/Melbourne"
  
  // Get Retell integration config
  const { data: assignment } = await adminClient
    .from("workspace_integration_assignments")
    .select(`
      partner_integration:partner_integrations (
        api_keys,
        config,
        is_active
      )
    `)
    .eq("workspace_id", campaign.workspace_id)
    .eq("provider", "retell")
    .single()
  
  let integrationConfig = null
  let apiKeys = null
  
  if (assignment?.partner_integration) {
    const partnerIntegration = assignment.partner_integration as any
    if (partnerIntegration.is_active) {
      integrationConfig = partnerIntegration.config || {}
      apiKeys = partnerIntegration.api_keys
    }
  }
  
  // Fallback to default partner integration
  if (!integrationConfig || !apiKeys?.default_secret_key) {
    const { data: defaultIntegration } = await adminClient
      .from("partner_integrations")
      .select("api_keys, config, is_active")
      .eq("partner_id", workspace.partner_id)
      .eq("provider", "retell")
      .eq("is_default", true)
      .eq("is_active", true)
      .single()
    
    if (defaultIntegration?.is_active) {
      integrationConfig = defaultIntegration.config || {}
      apiKeys = defaultIntegration.api_keys
    }
  }
  
  if (!apiKeys?.default_secret_key) {
    console.error(`[CallQueue] No Retell API key found for campaign ${campaignId}`)
    return null
  }
  
  // Get from number - first check agent's assigned phone, then shared outbound
  let fromNumber = integrationConfig?.shared_outbound_phone_number
  
  if (!fromNumber && agent.assigned_phone_number_id) {
    const { data: phoneNumber } = await adminClient
      .from("phone_numbers")
      .select("phone_number_e164, phone_number")
      .eq("id", agent.assigned_phone_number_id)
      .single()
    
    if (phoneNumber) {
      fromNumber = phoneNumber.phone_number_e164 || phoneNumber.phone_number
    }
  }
  
  if (!fromNumber) {
    console.error(`[CallQueue] No from number found for Retell campaign ${campaignId}`)
    return null
  }
  
  console.log(`[CallQueue] Retell config resolved: agentId=${agent.external_agent_id}, fromNumber=${fromNumber}, timezone=${timezone}`)
  
  return {
    provider: "retell",
    apiKey: apiKeys.default_secret_key,
    agentId: agent.external_agent_id,
    fromNumber,
    // System variable context
    timezone,
  }
}

/**
 * Get Inspra config for a campaign
 */
export async function getInspraConfigForCampaign(
  campaignId: string
): Promise<InspraConfig | null> {
  const adminClient = createAdminClient()

  console.log(`[CallQueue] Getting Inspra config for campaign: ${campaignId}`)

  const { data: campaign, error: campaignError } = await adminClient
    .from("call_campaigns")
    .select(`
      workspace_id,
      business_hours_config,
      timezone,
      agent:ai_agents!agent_id(
        external_agent_id,
        assigned_phone_number_id,
        external_phone_number,
        config
      )
    `)
    .eq("id", campaignId)
    .single()

  if (campaignError || !campaign?.agent) {
    console.error(`[CallQueue] Error fetching campaign: ${campaignError?.message}`)
    return null
  }

  const agent = campaign.agent as any

  const { data: workspace } = await adminClient
    .from("workspaces")
    .select("partner_id, settings")
    .eq("id", campaign.workspace_id)
    .single()

  if (!workspace?.partner_id) {
    return null
  }

  const workspaceSettings = workspace.settings as { timezone?: string } | null
  const timezone = workspaceSettings?.timezone || "Australia/Melbourne"

  const { data: assignment } = await adminClient
    .from("workspace_integration_assignments")
    .select(`
      partner_integration:partner_integrations (
        api_keys,
        config,
        is_active
      )
    `)
    .eq("workspace_id", campaign.workspace_id)
    .eq("provider", "inspra")
    .single()

  let apiKeys: any = null

  if (assignment?.partner_integration) {
    const partnerIntegration = assignment.partner_integration as any
    if (partnerIntegration.is_active) {
      apiKeys = partnerIntegration.api_keys
    }
  }

  if (!apiKeys?.default_secret_key) {
    const { data: defaultIntegration } = await adminClient
      .from("partner_integrations")
      .select("api_keys, is_active")
      .eq("partner_id", workspace.partner_id)
      .eq("provider", "inspra")
      .eq("is_default", true)
      .eq("is_active", true)
      .single()

    if (defaultIntegration?.is_active) {
      apiKeys = defaultIntegration.api_keys
    }
  }

  if (!apiKeys?.default_secret_key) {
    console.error(`[CallQueue] No Inspra API key found for campaign ${campaignId}`)
    return null
  }

  let fromNumber = agent.external_phone_number

  if (!fromNumber && agent.assigned_phone_number_id) {
    const { data: phoneNumber } = await adminClient
      .from("phone_numbers")
      .select("phone_number_e164, phone_number")
      .eq("id", agent.assigned_phone_number_id)
      .single()

    if (phoneNumber) {
      fromNumber = phoneNumber.phone_number_e164 || phoneNumber.phone_number
    }
  }

  if (!fromNumber) {
    console.error(`[CallQueue] No CLI/from number found for Inspra campaign ${campaignId}`)
    return null
  }

  const businessHoursConfig = campaign.business_hours_config as import("@/types/database.types").BusinessHoursConfig | null

  console.log(`[CallQueue] Inspra config resolved: agentId=${agent.external_agent_id}, cli=${fromNumber}, timezone=${timezone}, workspaceId=${campaign.workspace_id}`)

  return {
    provider: "inspra",
    apiKey: apiKeys.default_secret_key,
    agentId: agent.external_agent_id,
    fromNumber,
    timezone,
    workspaceId: campaign.workspace_id,
    businessHoursConfig,
  }
}

/**
 * Get provider config for a campaign (auto-detects VAPI or Retell)
 */
export async function getProviderConfigForCampaign(
  campaignId: string
): Promise<ProviderConfig | null> {
  const adminClient = createAdminClient()
  
  // Get campaign with agent to determine provider
  const { data: campaign, error } = await adminClient
    .from("call_campaigns")
    .select(`
      agent:ai_agents!agent_id(
        provider
      )
    `)
    .eq("id", campaignId)
    .single()
  
  if (error || !campaign?.agent) {
    console.error(`[CallQueue] Error determining provider for campaign ${campaignId}:`, error?.message)
    return null
  }
  
  const provider = (campaign.agent as any).provider
  console.log(`[CallQueue] Campaign ${campaignId} uses provider: ${provider}`)
  
  if (provider === "retell") {
    return getRetellConfigForCampaign(campaignId)
  } else if (provider === "inspra") {
    return getInspraConfigForCampaign(campaignId)
  } else {
    return getVapiConfigForCampaign(campaignId)
  }
}

// ============================================================================
// HELPERS
// ============================================================================

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

// ============================================================================
// EXPORTS
// ============================================================================

export {
  MAX_CONCURRENT_CALLS_PER_CAMPAIGN,
  MAX_CONCURRENT_CALLS_TOTAL,
  STALE_CALL_THRESHOLD_MINUTES,
}

