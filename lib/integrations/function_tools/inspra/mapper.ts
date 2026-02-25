/**
 * Inspra Tool Mapper
 * Maps internal FunctionTool format to Inspra AgentFunction format.
 */

import type { FunctionTool } from "@/types/database.types"
import type { InspraFunctionTool } from "./types"

// ============================================================================
// TOOL TYPE MAPPERS
// ============================================================================

function generateEventKey(tool: FunctionTool): string {
  return `tool_${(tool.name || "unnamed").replace(/\s+/g, "_").toLowerCase()}`
}

function mapToEndCallTool(tool: FunctionTool): InspraFunctionTool {
  return {
    type: "end_call",
    name: tool.name || "end_call",
    label: tool.description || "End Call",
    eventKey: generateEventKey(tool),
    functionPrompt:
      tool.description || "End the call when the conversation is complete.",
  }
}

function mapToApiRequestTool(tool: FunctionTool): InspraFunctionTool {
  return {
    type: "api_request",
    name: tool.name || "api_request",
    label: tool.description || tool.name || "API Request",
    eventKey: generateEventKey(tool),
    functionPrompt: tool.description || "",
    apiMethod: tool.method || "POST",
    apiUrl: tool.server_url || tool.url || null,
    headers: tool.headers || null,
    postBody: null,
  }
}

function mapToCustomFunctionTool(tool: FunctionTool): InspraFunctionTool {
  return {
    type: "function",
    name: tool.name,
    label: tool.description || tool.name,
    eventKey: generateEventKey(tool),
    functionPrompt: tool.description || "",
    customFunctionName: tool.name,
    customFunctionDescription: tool.description || null,
    apiMethod: tool.method || null,
    apiUrl: tool.server_url || tool.url || null,
    headers: tool.headers || null,
  }
}

function mapToCalendarTool(tool: FunctionTool): InspraFunctionTool {
  return {
    type: "calendar",
    name: tool.name,
    label: tool.description || tool.name,
    eventKey: generateEventKey(tool),
    functionPrompt: tool.description || "",
    calApiKey: null,
    calEventTypeId: null,
    calTimezone: null,
  }
}

// ============================================================================
// MAIN MAPPER FUNCTION
// ============================================================================

export function mapFunctionToolToInspra(
  tool: FunctionTool
): InspraFunctionTool | null {
  const toolType: string = tool.tool_type || "function"

  if (toolType === "end_call" || toolType === "endCall") {
    return mapToEndCallTool(tool)
  }

  if (toolType === "apiRequest" || toolType === "api_request") {
    return mapToApiRequestTool(tool)
  }

  if (
    toolType === "book_appointment" ||
    toolType === "cancel_appointment" ||
    toolType === "reschedule_appointment" ||
    toolType === "check_availability" ||
    toolType === "check_availability_cal" ||
    toolType === "book_appointment_cal"
  ) {
    return mapToCalendarTool(tool)
  }

  if (
    toolType === "function" ||
    toolType === "custom_function" ||
    toolType === "custom"
  ) {
    return mapToCustomFunctionTool(tool)
  }

  if (toolType === "dtmf" || toolType === "press_digit") {
    return {
      type: "function",
      name: tool.name || "press_digit",
      label: tool.description || "Press Digits (DTMF)",
      eventKey: generateEventKey(tool),
      functionPrompt:
        tool.description || "Send DTMF tones (keypad digits) during the call.",
    }
  }

  // For any other tool type, map as a generic function
  return mapToCustomFunctionTool(tool)
}

// ============================================================================
// BATCH MAPPER
// ============================================================================

export function mapFunctionToolsToInspra(
  tools: FunctionTool[]
): InspraFunctionTool[] {
  return tools
    .filter((tool) => tool.enabled !== false)
    .map((tool) => mapFunctionToolToInspra(tool))
    .filter((tool): tool is InspraFunctionTool => tool !== null)
}

// ============================================================================
// VALIDATION
// ============================================================================

export function validateToolForInspra(tool: FunctionTool): {
  valid: boolean
  errors: string[]
} {
  const errors: string[] = []

  if (!tool.name) {
    errors.push("Tool name is required")
  }

  if (!tool.description) {
    errors.push("Tool description is required")
  }

  return { valid: errors.length === 0, errors }
}
