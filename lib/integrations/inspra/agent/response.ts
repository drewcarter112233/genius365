/**
 * Inspra Response Handler
 * Processes Inspra API responses and updates Supabase.
 */

import { createClient } from "@supabase/supabase-js"
import type { AIAgent } from "@/types/database.types"
import type { InspraApiResult } from "./config"
import { mapFromInspra } from "./mapper"
import { env } from "@/lib/env"

// ============================================================================
// TYPES
// ============================================================================

export interface ProcessResponseResult {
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
// PROCESS INSPRA RESPONSE (create / update)
// ============================================================================

export async function processInspraResponse(
  providerResponse: InspraApiResult,
  agentId: string
): Promise<ProcessResponseResult> {
  if (!providerResponse.success || !providerResponse.data) {
    return {
      success: false,
      error: providerResponse.error || "No data in Inspra response",
    }
  }

  try {
    const supabase = getSupabaseAdmin()
    const mappedData = mapFromInspra(providerResponse.data)

    const { data: currentAgent, error: fetchError } = await supabase
      .from("ai_agents")
      .select("config, workspace_id")
      .eq("id", agentId)
      .single()

    if (fetchError) {
      return {
        success: false,
        error: `Failed to fetch current agent: ${fetchError.message}`,
      }
    }

    let baseUrl = (env.appUrl || "https://genius365.vercel.app").replace(
      /\/$/,
      ""
    )
    if (
      baseUrl &&
      !baseUrl.startsWith("http://") &&
      !baseUrl.startsWith("https://")
    ) {
      baseUrl = `https://${baseUrl}`
    }

    const isLocalhost =
      baseUrl.includes("localhost") || baseUrl.includes("127.0.0.1")
    if (isLocalhost) {
      console.warn(
        "[InspraResponse] WARNING: Webhook URL points to localhost. " +
        "Inspra will not be able to deliver webhooks. " +
        "Set NEXT_PUBLIC_APP_URL to your ngrok/public URL."
      )
    }

    const webhookUrl = currentAgent?.workspace_id
      ? `${baseUrl}/api/webhooks/w/${currentAgent.workspace_id}/inspra`
      : `${baseUrl}/api/webhooks/inspra`

    const mergedConfig = {
      ...(currentAgent?.config || {}),
      ...(mappedData.config || {}),
      provider_webhook_url: webhookUrl,
      provider_webhook_configured_at: new Date().toISOString(),
    }

    const { data: updatedAgent, error: updateError } = await supabase
      .from("ai_agents")
      .update({
        external_agent_id: mappedData.external_agent_id,
        config: mergedConfig,
        sync_status: "synced",
        needs_resync: false,
        last_synced_at: new Date().toISOString(),
        last_sync_error: null,
        ...(mappedData.model_provider && {
          model_provider: mappedData.model_provider,
        }),
        updated_at: new Date().toISOString(),
      })
      .eq("id", agentId)
      .select()
      .single()

    if (updateError) {
      return {
        success: false,
        error: `Failed to update agent: ${updateError.message}`,
      }
    }

    console.log(
      `[InspraResponse] Agent synced successfully. Webhook URL: ${webhookUrl}`
    )

    return {
      success: true,
      agent: updatedAgent as AIAgent,
    }
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error processing Inspra response",
    }
  }
}

// ============================================================================
// PROCESS DELETE RESPONSE
// ============================================================================

export async function processInspraDeleteResponse(
  providerResponse: InspraApiResult,
  agentId: string
): Promise<ProcessResponseResult> {
  if (!providerResponse.success) {
    return {
      success: false,
      error: providerResponse.error || "Failed to delete agent on Inspra",
    }
  }

  try {
    const supabase = getSupabaseAdmin()

    const { data: updatedAgent, error: updateError } = await supabase
      .from("ai_agents")
      .update({
        external_agent_id: null,
        sync_status: "not_synced",
        last_synced_at: new Date().toISOString(),
        last_sync_error: null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", agentId)
      .select()
      .single()

    if (updateError) {
      return {
        success: false,
        error: `Failed to update agent after Inspra deletion: ${updateError.message}`,
      }
    }

    return {
      success: true,
      agent: updatedAgent as AIAgent,
    }
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Unknown error processing delete response",
    }
  }
}
