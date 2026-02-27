import { NextRequest } from "next/server"
import { getWorkspaceContext } from "@/lib/api/workspace-auth"
import { apiResponse, unauthorized, notFound, serverError } from "@/lib/api/helpers"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceSlug: string; callId: string }> }
) {
  try {
    const { workspaceSlug, callId } = await params
    const context = await getWorkspaceContext(workspaceSlug)
    if (!context) return unauthorized()

    const { adminClient, workspace } = context

    const { data: conversation, error } = await adminClient
      .from("conversations")
      .select(`
        id,
        external_id,
        status,
        duration_seconds,
        total_cost,
        sentiment,
        started_at,
        ended_at,
        summary,
        transcript,
        caller_name,
        phone_number,
        recording_url,
        structured_data,
        analysis_data,
        call_successful,
        metadata,
        agent:ai_agents!inner(
          id,
          name,
          provider,
          description
        )
      `)
      .eq("id", callId)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)
      .single()

    if (error || !conversation) {
      return notFound("Call")
    }

    return apiResponse(conversation)
  } catch (error) {
    console.error("GET call details error:", error)
    return serverError()
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceSlug: string; callId: string }> }
) {
  try {
    const { workspaceSlug, callId } = await params
    const context = await getWorkspaceContext(workspaceSlug)
    if (!context) return unauthorized()

    const { adminClient, workspace } = context

    const { data: existing, error: fetchError } = await adminClient
      .from("conversations")
      .select("id")
      .eq("id", callId)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)
      .single()

    if (fetchError || !existing) {
      return notFound("Call")
    }

    const { error: deleteError } = await adminClient
      .from("conversations")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", callId)
      .eq("workspace_id", workspace.id)

    if (deleteError) {
      console.error("DELETE call error:", deleteError)
      return serverError()
    }

    return apiResponse({ success: true, message: "Call deleted successfully" })
  } catch (error) {
    console.error("DELETE call error:", error)
    return serverError()
  }
}
