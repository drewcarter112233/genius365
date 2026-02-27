/**
 * Inspra Agent Mapper
 * Transforms internal AIAgent schema to/from Inspra API format.
 */

import type { AIAgent, AgentConfig, FunctionTool } from "@/types/database.types"
import type {
  InspraAgentCreate,
  InspraAgentUpdate,
  InspraAgent,
  InspraAgentFunction,
  InspraWebhook,
} from "../types"
import { env } from "@/lib/env"

// ============================================================================
// DEFAULT VOICE
// ============================================================================

const DEFAULT_VOICE_ID = "21m00Tcm4TlvDq8ikWAM" // Rachel (ElevenLabs)

// ============================================================================
// MODEL MAPPING
// ============================================================================

/**
 * Maps internal model provider + model name to Inspra's "provider/model" format.
 * Inspra expects e.g. "openai/gpt-4o-mini".
 */
function mapModelToInspra(
  modelProvider: string | null | undefined,
  modelName: string | null | undefined
): string {
  const provider = modelProvider || "openai"
  const model = modelName || "gpt-4o-mini"
  return `${provider}/${model}`
}

/**
 * Maps Inspra's "provider/model" back to internal provider + model.
 */
function mapModelFromInspra(llmModel: string | undefined): {
  provider: string
  model: string
} {
  if (!llmModel) return { provider: "openai", model: "gpt-4o-mini" }
  const slashIndex = llmModel.indexOf("/")
  if (slashIndex === -1) return { provider: "openai", model: llmModel }
  return {
    provider: llmModel.slice(0, slashIndex),
    model: llmModel.slice(slashIndex + 1),
  }
}

// ============================================================================
// DIRECTION MAPPING
// ============================================================================

function mapDirectionToInspra(direction: string | null | undefined): string {
  if (direction === "inbound") return "Inbound"
  return "Outbound"
}

function mapDirectionFromInspra(
  agentCallType: string | undefined
): "inbound" | "outbound" {
  if (agentCallType?.toLowerCase() === "inbound") return "inbound"
  return "outbound"
}

// ============================================================================
// TOOL MAPPING: Internal FunctionTool → Inspra AgentFunction
// ============================================================================

function mapFunctionToolToInspra(tool: FunctionTool): InspraAgentFunction {
  return {
    type: tool.tool_type || "function",
    name: tool.name,
    label: tool.description || tool.name,
    eventKey: `tool_${tool.name}`,
    functionPrompt: tool.description || "",
    apiMethod: tool.method || null,
    apiUrl: tool.server_url || tool.url || null,
    headers: tool.headers || null,
    customFunctionName: tool.name,
    customFunctionDescription: tool.description || null,
  }
}

function mapFunctionToolsToInspra(
  tools: FunctionTool[] | undefined
): InspraAgentFunction[] {
  if (!tools || tools.length === 0) return []
  return tools
    .filter((t) => t.enabled !== false)
    .map(mapFunctionToolToInspra)
}

// ============================================================================
// WEBHOOK URL GENERATION
// ============================================================================

function getPublicBaseUrl(): string {
  let baseUrl = (env.appUrl || "https://genius365.vercel.app").replace(
    /\/$/,
    ""
  )
  if (!baseUrl.startsWith("http://") && !baseUrl.startsWith("https://")) {
    baseUrl = `https://${baseUrl}`
  }

  const isLocalhost =
    baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")

  if (isLocalhost) {
    console.warn(
      "[InspraMapper] WARNING: Webhook URL points to localhost which is not reachable by Inspra. " +
      "Set NEXT_PUBLIC_APP_URL to your public URL (e.g. ngrok tunnel) or deployed domain."
    )
  }

  return baseUrl
}

function getWebhookUrl(workspaceId: string | null | undefined): string {
  const baseUrl = getPublicBaseUrl()

  const url = workspaceId
    ? `${baseUrl}/api/webhooks/w/${workspaceId}/inspra`
    : `${baseUrl}/api/webhooks/inspra`

  console.log("[InspraMapper] Generated webhook URL:", url)
  return url
}

// ============================================================================
// MAPPER: Internal Schema → Inspra (Create)
// ============================================================================

export function mapToInspra(agent: AIAgent): InspraAgentCreate {
  const config = (agent.config || {}) as AgentConfig
  const webhookUrl = getWebhookUrl(agent.workspace_id)

  const webhookHeaders = webhookUrl.includes("ngrok")
    ? [{ title: "ngrok-skip-browser-warning", answer: "true", isTrue: true }]
    : []

  const firstSay = config.first_message || ""
  if (!firstSay) {
    console.warn(
      `[InspraMapper] Agent "${agent.name}" has no first_message. ` +
      "The AI will not speak first when the call connects. " +
      "Set a first_message in the agent config for better UX."
    )
  }

  const prompt = config.system_prompt || ""
  if (!prompt) {
    console.warn(
      `[InspraMapper] Agent "${agent.name}" has no system_prompt configured.`
    )
  }

  const payload: InspraAgentCreate = {
    agentName: agent.name,
    agentCallType: mapDirectionToInspra(agent.agent_direction),
    prompt,
    firstSay,
    llmModel: mapModelToInspra(
      agent.model_provider,
      config.model_settings?.model
    ),
    voiceId: config.voice_id || DEFAULT_VOICE_ID,
    voiceSource: "11labs",
    functions: mapFunctionToolsToInspra(config.tools),
    webhooks: [
      {
        type: "httpRequest",
        url: webhookUrl,
        isGetTab: false,
        listHeaders: webhookHeaders.length > 0 ? webhookHeaders : undefined,
      },
    ],
  }

  return payload
}

// ============================================================================
// MAPPER: Internal Schema → Inspra (Update)
// ============================================================================

export function mapToInspraUpdate(agent: AIAgent): InspraAgentUpdate {
  const config = (agent.config || {}) as AgentConfig
  const webhookUrl = getWebhookUrl(agent.workspace_id)

  const webhookHeaders = webhookUrl.includes("ngrok")
    ? [{ title: "ngrok-skip-browser-warning", answer: "true", isTrue: true }]
    : []

  const payload: InspraAgentUpdate = {
    agentName: agent.name,
    prompt: config.system_prompt || "",
    firstSay: config.first_message || "",
    llmModel: mapModelToInspra(
      agent.model_provider,
      config.model_settings?.model
    ),
    voiceId: config.voice_id || DEFAULT_VOICE_ID,
    functions: mapFunctionToolsToInspra(config.tools),
    webhooks: [
      {
        type: "httpRequest",
        url: webhookUrl,
        isGetTab: false,
        listHeaders: webhookHeaders.length > 0 ? webhookHeaders : undefined,
      },
    ],
  }

  return payload
}

// ============================================================================
// MAPPER: Inspra Agent → Internal Schema Update
// ============================================================================

export interface InspraAgentInternalUpdate {
  external_agent_id: string
  config?: Partial<AgentConfig>
  model_provider?: string
  agent_direction?: "inbound" | "outbound"
}

export function mapFromInspra(
  inspraAgent: InspraAgent
): InspraAgentInternalUpdate {
  const update: InspraAgentInternalUpdate = {
    external_agent_id: inspraAgent.docId,
  }

  const configUpdates: Partial<AgentConfig> = {}
  let hasConfigChanges = false

  if (inspraAgent.prompt) {
    configUpdates.system_prompt = inspraAgent.prompt
    hasConfigChanges = true
  }

  if (inspraAgent.firstSay) {
    configUpdates.first_message = inspraAgent.firstSay
    hasConfigChanges = true
  }

  if (inspraAgent.voiceId) {
    configUpdates.voice_id = inspraAgent.voiceId
    hasConfigChanges = true
  }

  if (inspraAgent.llmModel) {
    const { model } = mapModelFromInspra(inspraAgent.llmModel)
    configUpdates.model_settings = { model }
    hasConfigChanges = true
  }

  if (hasConfigChanges) {
    update.config = configUpdates
  }

  if (inspraAgent.llmModel) {
    const { provider } = mapModelFromInspra(inspraAgent.llmModel)
    update.model_provider = provider
  }

  if (inspraAgent.agentCallType) {
    update.agent_direction = mapDirectionFromInspra(inspraAgent.agentCallType)
  }

  return update
}
