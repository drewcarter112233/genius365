/**
 * Inspra Agent Sync
 * Orchestrates sync operations between internal agents and Inspra.
 *
 * Flow:
 * - CREATE: mapToInspra → createInspraAgent → processResponse
 * - UPDATE: mapToInspraUpdate → updateInspraAgent → processResponse
 * - DELETE: deleteInspraAgent → processDeleteResponse
 */

import { createClient } from "@supabase/supabase-js"
import type { AIAgent } from "@/types/database.types"
import { mapToInspra, mapToInspraUpdate } from "./mapper"
import {
  createInspraAgent,
  updateInspraAgent,
  deleteInspraAgent,
} from "./config"
import { processInspraResponse, processInspraDeleteResponse } from "./response"
import { logger } from "@/lib/logger"

const log = logger.child({ module: "InspraSync" })

// ============================================================================
// TYPES
// ============================================================================

export type SyncOperation = "create" | "update" | "delete"

export interface InspraSyncResult {
  success: boolean
  agent?: AIAgent
  error?: string
}

// ============================================================================
// SUPABASE CLIENT
// ============================================================================

function getSupabaseAdmin() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error("Missing Supabase environment variables")
  }

  return createClient(supabaseUrl, supabaseServiceKey)
}

// ============================================================================
// SHOULD SYNC CHECK
// ============================================================================

export function shouldSyncToInspra(agent: AIAgent): boolean {
  return agent.provider === "inspra"
}

// ============================================================================
// GET API KEY FOR AGENT (ORG-LEVEL FLOW)
// ============================================================================

async function getInspraApiKeyForAgent(
  agent: AIAgent
): Promise<string | null> {
  if (!agent.workspace_id) {
    log.error("Agent has no workspace_id, cannot fetch integration keys")
    return null
  }

  try {
    const supabase = getSupabaseAdmin()

    const { data: assignment, error: assignmentError } = await supabase
      .from("workspace_integration_assignments")
      .select(
        `
        partner_integration:partner_integrations (
          id,
          api_keys,
          is_active
        )
      `
      )
      .eq("workspace_id", agent.workspace_id)
      .eq("provider", "inspra")
      .single()

    if (assignmentError || !assignment?.partner_integration) {
      if (assignmentError?.code !== "PGRST116") {
        log.error("Assignment query error", {
          error: assignmentError?.message,
          code: assignmentError?.code,
        })
      }
      return null
    }

    const partnerIntegration = assignment.partner_integration as any
    if (!partnerIntegration.is_active) {
      log.debug("Assigned Inspra integration is not active")
      return null
    }

    const apiKeys = partnerIntegration.api_keys as any
    if (!apiKeys?.default_secret_key) {
      log.error("Assigned integration has no secret key")
      return null
    }

    return apiKeys.default_secret_key
  } catch (error) {
    log.error("Exception fetching API keys for agent", { error })
    return null
  }
}

// ============================================================================
// SAFE INSPRA SYNC
// ============================================================================

export async function safeInspraSync(
  agent: AIAgent,
  operation: SyncOperation = "create"
): Promise<InspraSyncResult> {
  log.info(`Starting ${operation} sync`, {
    agentId: agent.id,
    agentName: agent.name,
  })

  try {
    if (!shouldSyncToInspra(agent)) {
      log.debug("Skipping sync - agent is not Inspra provider")
      return { success: true }
    }

    log.debug("Fetching API key", { workspaceId: agent.workspace_id })
    const apiKey = await getInspraApiKeyForAgent(agent)

    if (!apiKey) {
      const errorMsg =
        "No Inspra API key configured. Please assign an API key in the agent settings."
      log.error(errorMsg)

      // Persist the error so users see it in the UI
      try {
        const supabase = getSupabaseAdmin()
        await supabase
          .from("ai_agents")
          .update({
            sync_status: "error",
            last_sync_error: errorMsg,
            updated_at: new Date().toISOString(),
          })
          .eq("id", agent.id)
      } catch {
        // Best effort
      }

      return { success: false, error: errorMsg }
    }

    log.debug(`API key found, proceeding with ${operation}`)

    switch (operation) {
      case "create": {
        log.info("Creating agent on Inspra")
        const payload = mapToInspra(agent)
        log.debug("Mapped payload for Inspra", {
          agentName: payload.agentName,
          llmModel: payload.llmModel,
        })
        const response = await createInspraAgent(payload, apiKey)
        const result = await processInspraResponse(response, agent.id)
        log.info("Create result", {
          success: result.success,
          error: result.error,
          externalId: result.agent?.external_agent_id,
        })
        return result
      }

      case "update": {
        if (!agent.external_agent_id) {
          log.info("No external_agent_id, creating new agent on Inspra")
          const payload = mapToInspra(agent)
          const response = await createInspraAgent(payload, apiKey)
          const result = await processInspraResponse(response, agent.id)
          log.info("Create (from update) result", {
            success: result.success,
            error: result.error,
            externalId: result.agent?.external_agent_id,
          })
          return result
        }

        log.info("Updating agent on Inspra", {
          externalAgentId: agent.external_agent_id,
        })
        const updatePayload = mapToInspraUpdate(agent)
        const response = await updateInspraAgent(
          agent.external_agent_id,
          updatePayload,
          apiKey
        )

        if (!response.success) {
          log.info("Update failed, creating new agent on Inspra instead")
          const createPayload = mapToInspra(agent)
          const createResponse = await createInspraAgent(createPayload, apiKey)
          const result = await processInspraResponse(
            createResponse,
            agent.id
          )
          log.info("Create (fallback) result", {
            success: result.success,
            error: result.error,
            externalId: result.agent?.external_agent_id,
          })
          return result
        }

        const result = await processInspraResponse(response, agent.id)
        log.info("Update result", {
          success: result.success,
          error: result.error,
          externalId: result.agent?.external_agent_id,
        })
        return result
      }

      case "delete": {
        if (!agent.external_agent_id) {
          log.debug("No external_agent_id, nothing to delete")
          return { success: true }
        }
        log.info("Deleting agent on Inspra", {
          externalAgentId: agent.external_agent_id,
        })
        const response = await deleteInspraAgent(
          agent.external_agent_id,
          apiKey
        )
        return await processInspraDeleteResponse(response, agent.id)
      }

      default:
        return { success: false, error: "Invalid sync operation" }
    }
  } catch (error) {
    log.error("Sync exception", { error })

    // Persist the error
    try {
      const supabase = getSupabaseAdmin()
      await supabase
        .from("ai_agents")
        .update({
          sync_status: "error",
          last_sync_error:
            error instanceof Error ? error.message : "Unknown sync error",
          updated_at: new Date().toISOString(),
        })
        .eq("id", agent.id)
    } catch {
      // Best effort
    }

    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown sync error",
    }
  }
}
