/**
 * Inspra Batch Calls API
 * Leverages Inspra's native batch API for campaign calling.
 *
 * Inspra handles batching server-side, so we submit the full call list
 * and Inspra manages concurrency, retries, and business hours.
 */

import type {
  InspraBatchCreate,
  InspraBatchResponse,
  InspraBatchAction,
  InspraBatchActionResponse,
  InspraBatchCallItem,
  InspraBusinessHour,
} from "./types"

// ============================================================================
// CONFIGURATION
// ============================================================================

const INSPRA_BASE_URL =
  process.env.INSPRA_API_BASE_URL || "https://api.inspra.ai"

// ============================================================================
// TYPES
// ============================================================================

export interface InspraBatchResult {
  success: boolean
  data?: {
    id: string
    batchRef: string
    totalCalls: number
    status: string
  }
  error?: string
}

export interface InspraBatchActionResult {
  success: boolean
  error?: string
}

export interface CreateInspraBatchParams {
  apiKey: string
  agentId: string
  cli: string
  callList: InspraBatchCallItem[]
  batchRef?: string
  /** ISO datetime string - calls won't start before this time */
  nbf?: string | null
  /** ISO datetime string - batch expires after this time */
  exp?: string | null
  blockRules?: string[] | null
  businessHours?: InspraBusinessHour[] | null
  baseUrl?: string | null
}

// ============================================================================
// CREATE BATCH
// ============================================================================

export async function createInspraBatch(
  params: CreateInspraBatchParams
): Promise<InspraBatchResult> {
  const {
    apiKey,
    agentId,
    cli,
    callList,
    batchRef,
    nbf,
    exp,
    blockRules,
    businessHours,
    baseUrl,
  } = params

  try {
    console.log("[InspraBatch] Creating batch:", {
      agentId,
      cli,
      totalCalls: callList.length,
      batchRef,
    })

    const payload: InspraBatchCreate = {
      agentId,
      cli,
      callList,
    }

    if (batchRef) payload.batchRef = batchRef
    if (nbf) payload.nbf = nbf
    if (exp) payload.exp = exp
    if (blockRules) payload.blockRules = blockRules
    if (businessHours) payload.businessHours = businessHours
    if (baseUrl) payload.baseUrl = baseUrl

    const response = await fetch(`${INSPRA_BASE_URL}/batch`, {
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
        "[InspraBatch] Create batch error:",
        response.status,
        errorData
      )
      return {
        success: false,
        error:
          (errorData.message as string) ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const result: InspraBatchResponse = await response.json()
    if (!result.success) {
      return { success: false, error: "Inspra API returned success=false" }
    }

    console.log("[InspraBatch] Batch created successfully:", {
      id: result.data.id,
      batchRef: result.data.batchRef,
      totalCalls: result.data.totalCalls,
      status: result.data.status,
    })

    return {
      success: true,
      data: {
        id: result.data.id,
        batchRef: result.data.batchRef,
        totalCalls: result.data.totalCalls,
        status: result.data.status || "queued",
      },
    }
  } catch (error) {
    console.error("[InspraBatch] Create batch exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error creating batch",
    }
  }
}

// ============================================================================
// TERMINATE BATCH
// ============================================================================

export async function terminateInspraBatch(params: {
  apiKey: string
  agentId: string
  batchRef: string
}): Promise<InspraBatchActionResult> {
  const { apiKey, agentId, batchRef } = params

  try {
    console.log("[InspraBatch] Terminating batch:", { agentId, batchRef })

    const payload: InspraBatchAction = { agentId, batchRef }

    const response = await fetch(`${INSPRA_BASE_URL}/batch/terminate`, {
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
        "[InspraBatch] Terminate error:",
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

    const result: InspraBatchActionResponse = await response.json()
    console.log("[InspraBatch] Batch terminated successfully")
    return { success: result.success }
  } catch (error) {
    console.error("[InspraBatch] Terminate exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error terminating batch",
    }
  }
}

// ============================================================================
// PAUSE BATCH
// ============================================================================

export async function pauseInspraBatch(params: {
  apiKey: string
  agentId: string
  batchRef: string
}): Promise<InspraBatchActionResult> {
  const { apiKey, agentId, batchRef } = params

  try {
    console.log("[InspraBatch] Pausing batch:", { agentId, batchRef })

    const payload: InspraBatchAction = { agentId, batchRef }

    const response = await fetch(`${INSPRA_BASE_URL}/batch/pause`, {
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
      console.error("[InspraBatch] Pause error:", response.status, errorData)
      return {
        success: false,
        error:
          (errorData.message as string) ||
          `Inspra API error: ${response.status}`,
      }
    }

    const result: InspraBatchActionResponse = await response.json()
    console.log("[InspraBatch] Batch paused successfully")
    return { success: result.success }
  } catch (error) {
    console.error("[InspraBatch] Pause exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error pausing batch",
    }
  }
}

// ============================================================================
// RESUME BATCH
// ============================================================================

export async function resumeInspraBatch(params: {
  apiKey: string
  agentId: string
  batchRef: string
}): Promise<InspraBatchActionResult> {
  const { apiKey, agentId, batchRef } = params

  try {
    console.log("[InspraBatch] Resuming batch:", { agentId, batchRef })

    const payload: InspraBatchAction = { agentId, batchRef }

    const response = await fetch(`${INSPRA_BASE_URL}/batch/resume`, {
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
      console.error("[InspraBatch] Resume error:", response.status, errorData)
      return {
        success: false,
        error:
          (errorData.message as string) ||
          `Inspra API error: ${response.status}`,
      }
    }

    const result: InspraBatchActionResponse = await response.json()
    console.log("[InspraBatch] Batch resumed successfully")
    return { success: result.success }
  } catch (error) {
    console.error("[InspraBatch] Resume exception:", error)
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error resuming batch",
    }
  }
}
