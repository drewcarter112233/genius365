/**
 * VAPI Structured Output API Client
 * Handles creating, updating, and deleting structured outputs for post-call analysis
 * @see https://docs.vapi.ai/api-reference/structured-outputs
 */

import type { PostCallAnalysisVariable } from "@/types/api.types"

const VAPI_BASE_URL = "https://api.vapi.ai"

// ============================================================================
// TYPES
// ============================================================================

export interface VapiStructuredOutput {
  id: string
  orgId: string
  name: string
  schema: {
    type: "object"
    properties: Record<string, unknown>
    required?: string[]
  }
  createdAt: string
  updatedAt: string
}

export interface VapiStructuredOutputPayload {
  name: string
  schema: {
    type: "object"
    properties: Record<string, unknown>
    required?: string[]
  }
}

export interface VapiStructuredOutputResponse {
  success: boolean
  data?: VapiStructuredOutput
  error?: string
}

export interface VapiStructuredOutputListResponse {
  success: boolean
  outputs?: VapiStructuredOutput[]
  error?: string
}

// ============================================================================
// SCHEMA BUILDERS
// ============================================================================

function mapVariableTypeToJsonSchemaType(type: PostCallAnalysisVariable["type"]): string {
  switch (type) {
    case "boolean":
      return "boolean"
    case "number":
      return "number"
    default:
      return "string"
  }
}

export function buildVapiStructuredOutputSchema(
  variables: PostCallAnalysisVariable[]
): VapiStructuredOutputPayload["schema"] {
  const properties: Record<string, unknown> = {}
  const required: string[] = []

  for (const variable of variables) {
    const propertySchema: Record<string, unknown> = {
      type: mapVariableTypeToJsonSchemaType(variable.type),
      description: variable.description || `The ${variable.name} extracted from the call`,
    }

    if (variable.type === "email") {
      propertySchema.format = "email"
    } else if (variable.type === "phone") {
      propertySchema.pattern = "^[+]?[0-9\\s\\-()]+$"
    }

    properties[variable.name] = propertySchema

    if (variable.required) {
      required.push(variable.name)
    }
  }

  return {
    type: "object",
    properties,
    ...(required.length > 0 ? { required } : {}),
  }
}

// ============================================================================
// API FUNCTIONS
// ============================================================================

export async function createVapiStructuredOutput(
  name: string,
  schema: VapiStructuredOutputPayload["schema"],
  apiKey: string
): Promise<VapiStructuredOutputResponse> {
  try {
    console.log("[VapiStructuredOutput] Creating structured output:", name)

    const response = await fetch(`${VAPI_BASE_URL}/structured-output`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ name, schema }),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[VapiStructuredOutput] Create error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          `VAPI API error: ${response.status} ${response.statusText}`,
      }
    }

    const data: VapiStructuredOutput = await response.json()
    console.log("[VapiStructuredOutput] Created successfully:", data.id)
    return {
      success: true,
      data,
    }
  } catch (error) {
    console.error("[VapiStructuredOutput] Create exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function updateVapiStructuredOutput(
  id: string,
  name: string,
  schema: VapiStructuredOutputPayload["schema"],
  apiKey: string
): Promise<VapiStructuredOutputResponse> {
  try {
    console.log("[VapiStructuredOutput] Updating structured output:", id)

    const response = await fetch(`${VAPI_BASE_URL}/structured-output/${id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ name, schema }),
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[VapiStructuredOutput] Update error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          `VAPI API error: ${response.status} ${response.statusText}`,
      }
    }

    const data: VapiStructuredOutput = await response.json()
    console.log("[VapiStructuredOutput] Updated successfully:", data.id)
    return {
      success: true,
      data,
    }
  } catch (error) {
    console.error("[VapiStructuredOutput] Update exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function deleteVapiStructuredOutput(
  id: string,
  apiKey: string
): Promise<{ success: boolean; error?: string }> {
  try {
    console.log("[VapiStructuredOutput] Deleting structured output:", id)

    const response = await fetch(`${VAPI_BASE_URL}/structured-output/${id}`, {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[VapiStructuredOutput] Delete error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          `VAPI API error: ${response.status} ${response.statusText}`,
      }
    }

    console.log("[VapiStructuredOutput] Deleted successfully:", id)
    return { success: true }
  } catch (error) {
    console.error("[VapiStructuredOutput] Delete exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function listVapiStructuredOutputs(
  apiKey: string
): Promise<VapiStructuredOutputListResponse> {
  try {
    console.log("[VapiStructuredOutput] Listing structured outputs")

    const response = await fetch(`${VAPI_BASE_URL}/structured-output`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[VapiStructuredOutput] List error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          `VAPI API error: ${response.status} ${response.statusText}`,
      }
    }

    const data: VapiStructuredOutput[] = await response.json()
    console.log("[VapiStructuredOutput] Listed successfully:", data.length, "outputs")
    return {
      success: true,
      outputs: data,
    }
  } catch (error) {
    console.error("[VapiStructuredOutput] List exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}

export async function getVapiStructuredOutput(
  id: string,
  apiKey: string
): Promise<VapiStructuredOutputResponse> {
  try {
    console.log("[VapiStructuredOutput] Getting structured output:", id)

    const response = await fetch(`${VAPI_BASE_URL}/structured-output/${id}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      console.error("[VapiStructuredOutput] Get error:", errorData)
      return {
        success: false,
        error:
          errorData.message ||
          `VAPI API error: ${response.status} ${response.statusText}`,
      }
    }

    const data: VapiStructuredOutput = await response.json()
    console.log("[VapiStructuredOutput] Retrieved successfully:", data.id)
    return {
      success: true,
      data,
    }
  } catch (error) {
    console.error("[VapiStructuredOutput] Get exception:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error occurred",
    }
  }
}
