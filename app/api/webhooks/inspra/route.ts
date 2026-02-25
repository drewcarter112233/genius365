/**
 * POST /api/webhooks/inspra
 *
 * Global Inspra webhook handler (fallback for non-workspace-scoped events).
 * Preferred handler is the workspace-scoped one at /api/webhooks/w/[workspaceId]/inspra.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    console.log("[Inspra Webhook Global] Received webhook")
    console.log("[Inspra Webhook Global] Payload:", JSON.stringify(body, null, 2))

    if (!prisma) {
      console.error("[Inspra Webhook Global] Prisma not configured")
      return NextResponse.json(
        { error: "Database not configured" },
        { status: 500 }
      )
    }

    const agentId =
      body?.call?.agentId || body?.agentId || body?.agent_id
    if (!agentId) {
      console.warn(
        "[Inspra Webhook Global] No agentId in payload, cannot route"
      )
      return NextResponse.json({ received: true })
    }

    const agent = await prisma.aiAgent.findFirst({
      where: {
        externalAgentId: agentId,
        provider: "inspra",
        deletedAt: null,
      },
      select: {
        id: true,
        workspaceId: true,
      },
    })

    if (!agent || !agent.workspaceId) {
      console.warn(
        `[Inspra Webhook Global] Agent not found for Inspra agent_id: ${agentId}`
      )
      return NextResponse.json({ received: true })
    }

    // Forward to workspace-scoped handler
    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL || "https://genius365.vercel.app"
    const workspaceWebhookUrl = `${baseUrl}/api/webhooks/w/${agent.workspaceId}/inspra`

    console.log(
      `[Inspra Webhook Global] Forwarding to workspace webhook: ${workspaceWebhookUrl}`
    )

    try {
      await fetch(workspaceWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    } catch (forwardError) {
      console.error(
        "[Inspra Webhook Global] Error forwarding to workspace webhook:",
        forwardError
      )
    }

    return NextResponse.json({ received: true })
  } catch (error) {
    console.error("[Inspra Webhook Global] Error:", error)
    return NextResponse.json(
      { error: "Webhook handler failed" },
      { status: 500 }
    )
  }
}
