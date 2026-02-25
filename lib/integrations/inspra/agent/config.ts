/**
 * Inspra Agent Config
 * Handles API communication with Inspra for agent CRUD operations.
 */

import type {
  InspraAgentCreate,
  InspraAgentUpdate,
  InspraAgent,
  InspraAgentResponse,
  InspraAgentDeleteResponse,
} from "../types"

// ============================================================================
// CONFIGURATION
// ============================================================================

const INSPRA_BASE_URL =
  process.env.INSPRA_API_BASE_URL || "https://api.inspra.ai"

// ============================================================================
// RESPONSE TYPE
// ============================================================================

export interface InspraApiResult {
  success: boolean
  data?: InspraAgent
  error?: string
}

// ============================================================================
// API FUNCTIONS
// ============================================================================

export async function createInspraAgent(
  payload: InspraAgentCreate,
  apiKey: string
): Promise<InspraApiResult> {
  try {
    console.log(
      "[InspraConfig] Creating agent with payload:",
      JSON.stringify(payload, null, 2)
    )

    const response = await fetch(`${INSPRA_BASE_URL}/agent/`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[InspraConfig] Create error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          errorData.detail?.[0]?.msg ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const result: InspraAgentResponse = await response.json()
    if (!result.success) {
      return { success: false, error: "Inspra API returned success=false" }
    }

    console.log(
      "[InspraConfig] Agent created successfully:",
      result.data.docId
    )
    return { success: true, data: result.data }
  } catch (error) {
    console.error("[InspraConfig] Create exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function updateInspraAgent(
  agentId: string,
  payload: InspraAgentUpdate,
  apiKey: string
): Promise<InspraApiResult> {
  try {
    const response = await fetch(`${INSPRA_BASE_URL}/agent/${agentId}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(payload),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[InspraConfig] Update error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          errorData.detail?.[0]?.msg ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const result: InspraAgentResponse = await response.json()
    if (!result.success) {
      return { success: false, error: "Inspra API returned success=false" }
    }

    return { success: true, data: result.data }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function deleteInspraAgent(
  agentId: string,
  apiKey: string
): Promise<InspraApiResult> {
  try {
    const response = await fetch(`${INSPRA_BASE_URL}/agent/${agentId}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error:
          errorData.message ||
          errorData.detail?.[0]?.msg ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const result: InspraAgentDeleteResponse = await response.json()
    if (!result.success) {
      return {
        success: false,
        error: result.message || "Inspra API returned success=false",
      }
    }

    return { success: true }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function getInspraAgent(
  agentId: string,
  apiKey: string
): Promise<InspraApiResult> {
  try {
    const response = await fetch(`${INSPRA_BASE_URL}/agent/${agentId}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      return {
        success: false,
        error:
          errorData.message ||
          errorData.detail?.[0]?.msg ||
          `Inspra API error: ${response.status} ${response.statusText}`,
      }
    }

    const result: InspraAgentResponse = await response.json()
    if (!result.success) {
      return { success: false, error: "Inspra API returned success=false" }
    }

    return { success: true, data: result.data }
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}
