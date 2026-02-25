/**
 * Inspra Tool Type Definitions
 * Type definitions for Inspra's function/tool format (AgentFunction).
 */

/**
 * Inspra function tool as expected by the Inspra API.
 * Maps to InspraAgentFunction in the main types file.
 */
export interface InspraFunctionTool {
  type: string
  name: string
  label: string
  eventKey: string
  functionPrompt: string
  phoneNumber?: string | null
  responseFormating?: string | null
  callOutcome?: string | null
  customFunctionName?: string | null
  customFunctionDescription?: string | null
  apiMethod?: string | null
  apiUrl?: string | null
  headers?: Record<string, string> | null
  openApiSchema?: string | null
  postBody?: string | null
  calApiKey?: string | null
  calEventTypeId?: string | null
  calTimezone?: string | null
}

/**
 * Inspra native tool types
 */
export type InspraNativeToolType =
  | "function"
  | "end_call"
  | "transfer_call"
  | "api_request"
  | "calendar"
  | "custom"

/**
 * Inspra tool type including all supported types
 */
export type InspraToolType = InspraNativeToolType | string
