import { NextRequest } from "next/server"
import { getWorkspaceContext } from "@/lib/api/workspace-auth"
import { apiResponse, unauthorized, serverError } from "@/lib/api/helpers"
import {
  calculateSentimentDistribution,
  categorizeSentiment,
} from "@/lib/integrations/sentiment"

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ workspaceSlug: string }> }
) {
  try {
    const { workspaceSlug } = await params
    const context = await getWorkspaceContext(workspaceSlug)
    if (!context) return unauthorized()

    const { adminClient, workspace } = context

    // Parse date range filter from query params
    const { searchParams } = new URL(request.url)
    const daysParam = searchParams.get("days")
    // If days is not provided or is 0, fetch all data (no date filter)
    const days = daysParam ? parseInt(daysParam, 10) : 0
    const agentFilter = searchParams.get("agent") || "all"
    const providerFilter = searchParams.get("provider") || "all" // New provider filter
    
    // Calculate the date range (only if days > 0)
    const endDate = new Date()
    let startDateISO: string | null = null
    if (days > 0) {
      const startDate = new Date()
      startDate.setDate(startDate.getDate() - days)
      startDateISO = startDate.toISOString()
    }

    // Get agent performance stats with sentiment
    const { data: agents } = await adminClient
      .from("ai_agents")
      .select("id, name, provider, is_active")
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)

    // Get conversation stats per agent (filtered by date range if specified)
    const agentStats = await Promise.all(
      (agents || []).map(async (agent) => {
        let agentQuery = adminClient
          .from("conversations")
          .select("status, duration_seconds, total_cost, sentiment")
          .eq("agent_id", agent.id)
          .is("deleted_at", null)
        
        // Only apply date filter if days > 0
        if (startDateISO) {
          agentQuery = agentQuery.gte("started_at", startDateISO)
        }
        
        const { data: convs } = await agentQuery

        const totalCalls = convs?.length || 0
        const completedCalls = convs?.filter((c) => c.status === "completed").length || 0
        const totalMinutes =
          (convs?.reduce((sum, c) => sum + (c.duration_seconds || 0), 0) ?? 0) / 60
        const totalCost = convs?.reduce((sum, c) => sum + (c.total_cost || 0), 0) ?? 0

        // Calculate sentiment distribution
        let sentimentCounts = {
          positive: 0,
          negative: 0,
          neutral: 0,
        }
        const sentimentScores: number[] = []

        convs?.forEach((conv) => {
          const sentiment = conv.sentiment as "positive" | "negative" | "neutral" | null
          if (sentiment) {
            const counts = categorizeSentiment(sentiment)
            sentimentCounts.positive += counts.positive
            sentimentCounts.negative += counts.negative
            sentimentCounts.neutral += counts.neutral
          }
        })

        return {
          id: agent.id,
          name: agent.name,
          provider: agent.provider,
          is_active: agent.is_active,
          total_calls: totalCalls,
          completed_calls: completedCalls,
          success_rate: totalCalls > 0 ? (completedCalls / totalCalls) * 100 : 0,
          total_minutes: Math.round(totalMinutes * 100) / 100,
          total_cost: Math.round(totalCost * 100) / 100,
          sentiment: sentimentCounts,
          sentiment_distribution: calculateSentimentDistribution(
            sentimentCounts.positive,
            sentimentCounts.negative,
            sentimentCounts.neutral
          ),
        }
      })
    )

    // Get overall workspace stats with sentiment (filtered by date range, agent, and provider)
    let workspaceQuery = adminClient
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
        caller_name,
        phone_number,
        structured_data,
        analysis_data,
        call_successful,
        agent:ai_agents!inner(id, name, provider)
      `)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)
      .order("started_at", { ascending: false })
    
    // Only apply date filter if days > 0
    if (startDateISO) {
      workspaceQuery = workspaceQuery.gte("started_at", startDateISO)
    }
    
    if (agentFilter !== "all") {
      workspaceQuery = workspaceQuery.eq("agent_id", agentFilter)
    }
    
    // Apply provider filter via agent relationship
    if (providerFilter !== "all") {
      workspaceQuery = workspaceQuery.eq("agent.provider", providerFilter)
    }
    
    const { data: allConversations } = await workspaceQuery

    const allTotalCalls = allConversations?.length || 0
    const allCompletedCalls =
      allConversations?.filter((c) => c.status === "completed").length || 0
    const allTotalMinutes =
      (allConversations?.reduce((sum, c) => sum + (c.duration_seconds || 0), 0) ?? 0) / 60
    const allTotalCost =
      allConversations?.reduce((sum, c) => sum + (c.total_cost || 0), 0) ?? 0

    // Calculate overall sentiment
    let overallSentimentCounts = {
      positive: 0,
      negative: 0,
      neutral: 0,
    }

    // Post-call analysis stats
    let callSuccessfulCount = 0
    let callFailedCount = 0
    let callsWithStructuredData = 0
    let callsWithAnalysisData = 0
    const structuredDataFields: Record<string, { count: number; values: string[] }> = {}
    const providerBreakdown: Record<string, number> = {}

    allConversations?.forEach((conv) => {
      const sentiment = conv.sentiment as "positive" | "negative" | "neutral" | null
      if (sentiment) {
        const counts = categorizeSentiment(sentiment)
        overallSentimentCounts.positive += counts.positive
        overallSentimentCounts.negative += counts.negative
        overallSentimentCounts.neutral += counts.neutral
      }
      
      // Track call success metrics
      if (conv.call_successful === true) {
        callSuccessfulCount++
      } else if (conv.call_successful === false) {
        callFailedCount++
      }
      
      // Track structured data
      if (conv.structured_data && typeof conv.structured_data === "object") {
        callsWithStructuredData++
        // Aggregate structured data field names and sample values
        const structuredData = conv.structured_data as Record<string, unknown>
        Object.entries(structuredData).forEach(([key, value]) => {
          if (!structuredDataFields[key]) {
            structuredDataFields[key] = { count: 0, values: [] }
          }
          structuredDataFields[key].count++
          // Store sample values (max 5 unique)
          if (value !== null && value !== undefined) {
            const strValue = String(value)
            if (!structuredDataFields[key].values.includes(strValue) && structuredDataFields[key].values.length < 5) {
              structuredDataFields[key].values.push(strValue)
            }
          }
        })
      }
      
      // Track analysis data presence
      if (conv.analysis_data) {
        callsWithAnalysisData++
      }
      
      // Track provider breakdown
      const provider = (conv.agent as { provider?: string })?.provider || "unknown"
      providerBreakdown[provider] = (providerBreakdown[provider] || 0) + 1
    })

    // Build list of ALL calls for detail view (detail page handles empty states)
    const allCallsForDetailView = allConversations
      ?.map((conv) => ({
        id: conv.id,
        external_id: conv.external_id,
        status: conv.status,
        duration_seconds: conv.duration_seconds,
        total_cost: conv.total_cost,
        sentiment: conv.sentiment,
        started_at: conv.started_at,
        ended_at: conv.ended_at,
        summary: conv.summary,
        caller_name: conv.caller_name,
        phone_number: conv.phone_number,
        structured_data: conv.structured_data,
        analysis_data: conv.analysis_data,
        call_successful: conv.call_successful,
        agent: conv.agent,
        has_analysis: !!(conv.structured_data || conv.analysis_data || conv.call_successful !== null),
      })) || []
    
    // Calculate average sentiment score (positive=100, neutral=50, negative=0)
    const sentimentTotal = overallSentimentCounts.positive + overallSentimentCounts.negative + overallSentimentCounts.neutral
    const avgSentimentScore = sentimentTotal > 0 
      ? Math.round(
          ((overallSentimentCounts.positive * 100 + overallSentimentCounts.neutral * 50 + overallSentimentCounts.negative * 0) / sentimentTotal)
        )
      : 0
    
    // Calculate call success rate from post-call analysis
    const callsWithSuccessEvaluation = callSuccessfulCount + callFailedCount
    const callSuccessRate = callsWithSuccessEvaluation > 0 
      ? (callSuccessfulCount / callsWithSuccessEvaluation) * 100 
      : null

    // Calculate calls by date for trend data (using actual dates)
    const callsByDate: Record<string, { count: number; cost: number; duration: number }> = {}
    
    // Initialize dates in the range with zero values (only if specific date range is requested)
    if (days > 0) {
      for (let i = 0; i < days; i++) {
        const date = new Date()
        date.setDate(date.getDate() - (days - 1 - i))
        const dateKey = date.toISOString().split("T")[0] as string // YYYY-MM-DD format
        callsByDate[dateKey] = { count: 0, cost: 0, duration: 0 }
      }
    }

    // Calculate duration distribution buckets
    const durationBuckets = {
      "0-1 min": 0,
      "1-2 min": 0,
      "2-5 min": 0,
      "5-10 min": 0,
      "10+ min": 0,
    }

    allConversations?.forEach((conv) => {
      // Aggregate by actual date
      if (conv.started_at) {
        const dateKey = new Date(conv.started_at).toISOString().split("T")[0] as string
        if (dateKey) {
          // Initialize date if not exists (for "all time" mode)
          if (!callsByDate[dateKey]) {
            callsByDate[dateKey] = { count: 0, cost: 0, duration: 0 }
          }
          callsByDate[dateKey].count += 1
          callsByDate[dateKey].cost += conv.total_cost || 0
          callsByDate[dateKey].duration += conv.duration_seconds || 0
        }
      }
      
      // Calculate duration distribution
      const durationMinutes = (conv.duration_seconds || 0) / 60
      if (durationMinutes < 1) {
        durationBuckets["0-1 min"] += 1
      } else if (durationMinutes < 2) {
        durationBuckets["1-2 min"] += 1
      } else if (durationMinutes < 5) {
        durationBuckets["2-5 min"] += 1
      } else if (durationMinutes < 10) {
        durationBuckets["5-10 min"] += 1
      } else {
        durationBuckets["10+ min"] += 1
      }
    })

    return apiResponse({
      agents: agentStats,
      summary: {
        total_agents: agents?.length || 0,
        total_calls: allTotalCalls,
        completed_calls: allCompletedCalls,
        success_rate: allTotalCalls > 0 ? (allCompletedCalls / allTotalCalls) * 100 : 0,
        total_minutes: Math.round(allTotalMinutes * 100) / 100,
        total_cost: Math.round(allTotalCost * 100) / 100,
        avg_cost_per_call: allTotalCalls > 0 ? allTotalCost / allTotalCalls : 0,
        sentiment: overallSentimentCounts,
        sentiment_distribution: calculateSentimentDistribution(
          overallSentimentCounts.positive,
          overallSentimentCounts.negative,
          overallSentimentCounts.neutral
        ),
        avg_sentiment_score: avgSentimentScore,
      },
      trends: {
        calls_by_date: callsByDate,
        duration_distribution: durationBuckets,
      },
      // Post-call analysis aggregation
      post_call_analysis: {
        calls_with_structured_data: callsWithStructuredData,
        calls_with_analysis_data: callsWithAnalysisData,
        call_success_stats: {
          successful: callSuccessfulCount,
          failed: callFailedCount,
          success_rate: callSuccessRate,
        },
        structured_data_fields: structuredDataFields,
        provider_breakdown: providerBreakdown,
        // All calls for detail view (detail page handles empty states)
        calls: allCallsForDetailView,
      },
      // Applied filters for reference
      filters: {
        days: days || "all",
        agent: agentFilter,
        provider: providerFilter,
      },
    })
  } catch (error) {
    console.error("GET analytics error:", error)
    return serverError()
  }
}
