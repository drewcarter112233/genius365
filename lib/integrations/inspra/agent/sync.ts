/**
 * Inspra Agent Sync
 * Orchestrates sync operations between internal agents and Inspra.
 *
 * Flow:
 * - CREATE: mapToInspra → createInspraAgent → processResponse
 * - UPDATE: mapToInspraUpdate → updateInspraAgent → processResponse
 * - DELETE: deleteInspraAgent → processDeleteResponse
 *
 * IMPORTANT: Inspra has NO deploy API. After creating or updating an agent
 * via the API, the agent must be manually "deployed" from Inspra's dashboard
 * (clicking the Deploy button). Without deployment, the agent's config is
 * saved but calls will ring without AI voice.
 *
 * The sync marks agents as `needs_deploy: true` in config so the UI can
 * prompt users to deploy from Inspra's dashboard.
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
// DEPLOY STATUS HELPER
// ============================================================================

async function markNeedsDeploy(agentId: string): Promise<void> {
  try {
    const supabase = getSupabaseAdmin()
    const { data: agent } = await supabase
      .from("ai_agents")
      .select("config")
      .eq("id", agentId)
      .single()

    const currentConfig = (agent?.config || {}) as Record<string, unknown>
    await supabase
      .from("ai_agents")
      .update({
        config: {
          ...currentConfig,
          inspra_needs_deploy: true,
          inspra_deploy_reminded_at: new Date().toISOString(),
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", agentId)
  } catch {
    // Best effort — don't fail the sync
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

        if (result.success) {
          // Mark that the agent needs manual deployment from Inspra's dashboard.
          // Inspra has no deploy API — the Deploy button in their dashboard
          // must be clicked for the AI to attach to calls.
          await markNeedsDeploy(agent.id)
          log.info("Agent created on Inspra — NEEDS MANUAL DEPLOY from Inspra dashboard", {
            externalId: result.agent?.external_agent_id,
          })
        }
        return result
      }

      case "update": {
        if (!agent.external_agent_id) {
          log.info("No external_agent_id, creating new agent on Inspra")
          const payload = mapToInspra(agent)
          const response = await createInspraAgent(payload, apiKey)
          const result = await processInspraResponse(response, agent.id)
          if (result.success) {
            await markNeedsDeploy(agent.id)
            log.info("Agent created — NEEDS MANUAL DEPLOY from Inspra dashboard")
          }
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
          const result = await processInspraResponse(createResponse, agent.id)
          if (result.success) {
            await markNeedsDeploy(agent.id)
            log.info("Agent re-created — NEEDS MANUAL DEPLOY from Inspra dashboard")
          }
          return result
        }

        // PATCH update succeeded. If agent was already deployed,
        // Inspra may require re-deploy from dashboard for changes to take effect.
        const result = await processInspraResponse(response, agent.id)
        if (result.success) {
          await markNeedsDeploy(agent.id)
          log.info("Agent updated — may need re-deploy from Inspra dashboard for changes to take effect")
        }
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
