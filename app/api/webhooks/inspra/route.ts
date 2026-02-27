/**
 * POST|GET /api/webhooks/inspra
 *
 * Global Inspra webhook handler (fallback for non-workspace-scoped events).
 * Supports both POST (preferred) and GET (Inspra sends GET when isGetTab=true).
 * Preferred handler is the workspace-scoped one at /api/webhooks/w/[workspaceId]/inspra.
 */

import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    console.log("[Inspra Webhook Global] Received webhook (POST)")
    console.log("[Inspra Webhook Global] Payload:", JSON.stringify(body, null, 2))

    if (!prisma) {
      console.error("[Inspra Webhook Global] Prisma not configured")
      return NextResponse.json(
        { error: "Database not configured" },
        { status: 500 }
      )
    }

    // Extract agentId from various payload formats:
    // - { event, call: { agentId } } — structured event
    // - { agentId } or { agent_id } — direct/unwrapped
    // - { attributes: { agent_id } } — call completed webhook (actual Inspra format)
    const agentId =
      body?.call?.agentId ||
      body?.agentId ||
      body?.agent_id ||
      (body?.attributes as Record<string, unknown>)?.agent_id
    if (!agentId) {
      console.warn(
        "[Inspra Webhook Global] No agentId in payload, cannot route. Keys:", Object.keys(body)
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

export async function GET(request: NextRequest) {
  console.log("[Inspra Webhook Global] Received GET webhook")

  const url = new URL(request.url)
  const params: Record<string, string> = {}
  url.searchParams.forEach((value, key) => {
    params[key] = value
  })

  if (Object.keys(params).length === 0) {
    return NextResponse.json({ status: "ok", method: "GET" })
  }

  console.log("[Inspra Webhook Global] GET params:", JSON.stringify(params))

  const syntheticRequest = new NextRequest(request.url, {
    method: "POST",
    headers: request.headers,
    body: JSON.stringify(params),
  })

  return POST(syntheticRequest)
}
