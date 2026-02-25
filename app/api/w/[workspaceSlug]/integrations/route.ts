import { NextRequest, NextResponse } from "next/server"
import { getWorkspaceContext, checkWorkspacePaywall } from "@/lib/api/workspace-auth"
import { apiResponse, apiError, unauthorized, forbidden, serverError } from "@/lib/api/helpers"
import { createWorkspaceIntegrationSchema } from "@/types/database.types"
import { createAuditLog, getRequestMetadata } from "@/lib/audit"

/**
 * @deprecated This route is deprecated. Use org-level integrations at /api/partner/integrations instead.
 * Workspace-level integrations will be removed in a future release.
 * 
 * Migration path:
 * 1. Create org-level integration at POST /api/partner/integrations
 * 2. Assign to workspace at POST /api/partner/workspaces/[id]/integrations
 */

interface RouteContext {
  params: Promise<{ workspaceSlug: string }>
}

// Deprecation date - when this API will be removed
const SUNSET_DATE = "2026-06-01"

/**
 * Add deprecation headers to response per RFC 8594
 */
function addDeprecationHeaders(response: NextResponse): NextResponse {
  response.headers.set("Deprecation", "true")
  response.headers.set("Sunset", SUNSET_DATE)
  response.headers.set(
    "Link",
    '</api/partner/integrations>; rel="successor-version"'
  )
  return response
}

/**
 * Log deprecation warning for monitoring
 */
function logDeprecationWarning(method: string, workspaceSlug: string): void {
  console.warn(
    `[DEPRECATED] ${method} /api/w/${workspaceSlug}/integrations - ` +
    `Use org-level integrations at /api/partner/integrations instead. ` +
    `This endpoint will be removed after ${SUNSET_DATE}.`
  )
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { workspaceSlug } = await params
    
    // Log deprecation warning
    logDeprecationWarning("GET", workspaceSlug)
    
    const ctx = await getWorkspaceContext(workspaceSlug)

    if (!ctx) {
      return unauthorized()
    }

    const { data: integrations, error } = await ctx.adminClient
      .from("workspace_integrations")
      .select(
        "id, workspace_id, provider, name, api_keys, is_active, config, created_at, updated_at"
      )
      .eq("workspace_id", ctx.workspace.id)
      .order("created_at", { ascending: false })

    if (error) {
      console.error("List integrations error:", error)
      return apiError("Failed to fetch integrations")
    }

    // Return safe version without exposing full API keys or secrets in config
    const safeIntegrations = (integrations || []).map((integration: any) => {
      const isAlgolia = integration.provider === "algolia"
      const safeConfig = isAlgolia
        ? {
            app_id: integration.config?.app_id,
            call_logs_index: integration.config?.call_logs_index,
            has_admin_api_key: !!integration.config?.admin_api_key,
            has_search_api_key: !!integration.config?.search_api_key,
          }
        : integration.config

      return {
      id: integration.id,
      workspace_id: integration.workspace_id,
      provider: integration.provider,
      name: integration.name,
      has_public_key: !!integration.api_keys?.default_public_key,
      additional_keys_count: integration.api_keys?.additional_keys?.length || 0,
      is_active: integration.is_active,
      config: safeConfig,
      created_at: integration.created_at,
      updated_at: integration.updated_at,
      }
    })

    // Include deprecation notice in response body
    const response = apiResponse({ 
      data: safeIntegrations,
      _deprecation: {
        warning: "This endpoint is deprecated. Use org-level integrations at /org/integrations instead.",
        migration: "Manage API keys at the organization level and assign them to workspaces.",
        successor: "/api/partner/integrations",
        sunset: SUNSET_DATE
      }
    })
    return addDeprecationHeaders(response)
  } catch (error) {
    console.error("GET /api/w/[slug]/integrations error:", error)
    return serverError()
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { workspaceSlug } = await params
    
    console.log(`[Integration POST] Starting for workspace: ${workspaceSlug}`)
    
    // Log deprecation warning
    logDeprecationWarning("POST", workspaceSlug)
    
    const ctx = await getWorkspaceContext(workspaceSlug, ["owner", "admin"])

    if (!ctx) {
      console.log(`[Integration POST] No context - unauthorized`)
      return forbidden("Only workspace admins can manage integrations")
    }
    
    console.log(`[Integration POST] Context obtained for workspace ID: ${ctx.workspace.id}`)

    // Check paywall - block integration creation if credits exhausted
    const paywallError = await checkWorkspacePaywall(ctx.workspace.id, workspaceSlug)
    if (paywallError) {
      console.log(`[Integration POST] Paywall error`)
      return paywallError
    }

    const body = await request.json()
    console.log(`[Integration POST] Request body:`, { 
      provider: body.provider, 
      name: body.name,
      hasSecretKey: !!body.default_secret_key,
      secretKeyLength: body.default_secret_key?.length
    })
    
    const validation = createWorkspaceIntegrationSchema.safeParse(body)

    if (!validation.success) {
      console.log(`[Integration POST] Validation failed:`, validation.error.issues)
      return apiError(validation.error.issues[0]?.message ?? "Validation failed")
    }
    
    console.log(`[Integration POST] Validation passed for provider: ${validation.data.provider}`)

    // Check if integration already exists for this provider
    const { data: existing, error: existingError } = await ctx.adminClient
      .from("workspace_integrations")
      .select("id, is_active")
      .eq("workspace_id", ctx.workspace.id)
      .eq("provider", validation.data.provider)
      .single()

    console.log(`[Integration POST] Existing check:`, { 
      existing: existing ? { id: existing.id, is_active: existing.is_active } : null,
      error: existingError?.message 
    })

    // Construct api_keys object
    const apiKeys = {
      default_secret_key: validation.data.default_secret_key,
      default_public_key: validation.data.default_public_key || null,
      additional_keys: validation.data.additional_keys || [],
    }

    let integration
    let error

    if (existing) {
      console.log(`[Integration POST] Updating existing integration: ${existing.id}`)
      // If an integration exists (active or inactive), update it and reactivate
      const result = await ctx.adminClient
        .from("workspace_integrations")
        .update({
          name: validation.data.name,
          api_keys: apiKeys,
          config: validation.data.config || {},
          is_active: true,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select(
          "id, workspace_id, provider, name, api_keys, is_active, config, created_at, updated_at"
        )
        .single()
      
      integration = result.data
      error = result.error
      console.log(`[Integration POST] Update result:`, { 
        success: !!integration, 
        error: error?.message 
      })
    } else {
      console.log(`[Integration POST] Creating new integration`)
      // Create new integration
      const result = await ctx.adminClient
        .from("workspace_integrations")
        .insert({
          workspace_id: ctx.workspace.id,
          provider: validation.data.provider,
          name: validation.data.name,
          api_keys: apiKeys,
          config: validation.data.config || {},
          created_by: ctx.user.id,
          is_active: true,
        })
        .select(
          "id, workspace_id, provider, name, api_keys, is_active, config, created_at, updated_at"
        )
        .single()
      
      integration = result.data
      error = result.error
      console.log(`[Integration POST] Insert result:`, { 
        success: !!integration, 
        error: error?.message 
      })
    }

    if (error || !integration) {
      console.error("[Integration POST] Database error:", error)
      return apiError("Failed to create integration")
    }
    
    console.log(`[Integration POST] Success! Integration ID: ${integration.id}`)

    // Audit log
    const { ipAddress, userAgent } = getRequestMetadata(request)
    await createAuditLog({
      userId: ctx.user.id,
      workspaceId: ctx.workspace.id,
      action: existing ? "integration.reactivated" : "integration.created",
      entityType: "workspace_integration",
      entityId: integration.id,
      newValues: {
        provider: validation.data.provider,
        name: validation.data.name,
        additional_keys_count: apiKeys.additional_keys.length,
        reactivated: !!existing,
      },
      ipAddress,
      userAgent,
    })

    // Return safe version with deprecation notice
    const safeIntegration = {
      id: integration.id,
      workspace_id: integration.workspace_id,
      provider: integration.provider,
      name: integration.name,
      has_public_key: !!integration.api_keys?.default_public_key,
      additional_keys_count: integration.api_keys?.additional_keys?.length || 0,
      is_active: integration.is_active,
      config: integration.config,
      created_at: integration.created_at,
      updated_at: integration.updated_at,
      _deprecation: {
        warning: "Workspace-level integrations are deprecated. Consider using org-level integrations.",
        migration: "Create integrations at /org/integrations and assign to workspaces.",
        successor: "/api/partner/integrations",
        sunset: SUNSET_DATE
      }
    }

    const response = apiResponse(safeIntegration, 201)
    return addDeprecationHeaders(response)
  } catch (error) {
    console.error("POST /api/w/[slug]/integrations error:", error)
    return serverError()
  }
}
