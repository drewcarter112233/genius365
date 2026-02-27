"use client"

import { useState, useMemo } from "react"
import { useParams } from "next/navigation"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Phone,
  Clock,
  DollarSign,
  CheckCircle,
  TrendingUp,
  TrendingDown,
  Download,
  Calendar,
  Smile,
  Meh,
  Frown,
  Loader2,
  Database,
  BarChart3,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Skeleton } from "@/components/ui/skeleton"
import { useWorkspaceAnalytics, formatDurationShort } from "@/lib/hooks/use-workspace-analytics"
import { useToast } from "@/lib/hooks/use-toast"
import { StructuredDataPanel } from "@/components/workspace/analytics/structured-data-panel"

interface AnalyticsPageProps {}

// Safe default values for analytics data
const defaultSummary = {
  total_agents: 0,
  total_calls: 0,
  completed_calls: 0,
  success_rate: 0,
  total_minutes: 0,
  total_cost: 0,
  avg_cost_per_call: 0,
  sentiment: { positive: 0, negative: 0, neutral: 0 },
  sentiment_distribution: { positive_percent: 0, negative_percent: 0, neutral_percent: 0 },
  avg_sentiment_score: 0,
}

const defaultTrends = {
  calls_by_date: {},
  duration_distribution: {
    "0-1 min": 0,
    "1-2 min": 0,
    "2-5 min": 0,
    "5-10 min": 0,
    "10+ min": 0,
  },
}

export default function WorkspaceAnalyticsPage(props: AnalyticsPageProps) {
  const params = useParams()
  const workspaceSlug = params.workspaceSlug as string
  const baseUrl = `/w/${workspaceSlug}`
  const { success: showSuccess, error: showError } = useToast()
  const [isExporting, setIsExporting] = useState(false)

  const [dateRange, setDateRange] = useState("1") // Default to current day
  const [selectedAgent, setSelectedAgent] = useState("all")
  const [chartType, setChartType] = useState<"calls" | "duration" | "cost">("calls")
  const [activeTab, setActiveTab] = useState<"overview" | "post-call-analysis">("overview")

  // Fetch real analytics data with filters
  // days: 0 means "all time" (no date filter)
  const { data: analyticsData, isLoading, error } = useWorkspaceAnalytics({
    days: dateRange === "all" ? 0 : parseInt(dateRange, 10),
    agent: selectedAgent,
  })

  // Safely extract data with defaults to prevent undefined errors
  // ALL hooks must be called before any conditional returns (Rules of Hooks)
  const summary = useMemo(() => analyticsData?.summary ?? defaultSummary, [analyticsData])
  const agents = useMemo(() => analyticsData?.agents ?? [], [analyticsData])
  const trends = useMemo(() => analyticsData?.trends ?? defaultTrends, [analyticsData])
  const postCallAnalysis = useMemo(() => analyticsData?.post_call_analysis ?? null, [analyticsData])
  
  // Filter agents for the performance table based on selected agent
  const filteredAgents = useMemo(() => {
    if (selectedAgent === "all") {
      return agents
    }
    return agents.filter(agent => agent.id === selectedAgent)
  }, [agents, selectedAgent])

  // Process calls by date with safe access
  const callsByDate = useMemo(() => {
    const callsData = trends.calls_by_date || {}
    return Object.entries(callsData)
      .sort(([a], [b]) => a.localeCompare(b)) // Sort by date ascending
      .map(([label, data]) => {
        const dayData = data as { count?: number; duration?: number; cost?: number } | undefined
        return {
          label,
          // Format date label as MM/DD for display
          displayLabel: new Date(label + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          count: dayData?.count ?? 0,
          duration: dayData?.duration ?? 0,
          cost: dayData?.cost ?? 0,
        }
      })
  }, [trends.calls_by_date])
  
  // Duration distribution data with safe defaults
  const durationDistribution = useMemo(() => ({
    "0-1 min": trends.duration_distribution?.["0-1 min"] ?? 0,
    "1-2 min": trends.duration_distribution?.["1-2 min"] ?? 0,
    "2-5 min": trends.duration_distribution?.["2-5 min"] ?? 0,
    "5-10 min": trends.duration_distribution?.["5-10 min"] ?? 0,
    "10+ min": trends.duration_distribution?.["10+ min"] ?? 0,
  }), [trends.duration_distribution])

  // Calculate sentiment percentages with safe access
  const sentimentData = useMemo(() => {
    const positive = summary.sentiment?.positive ?? 0
    const negative = summary.sentiment?.negative ?? 0
    const neutral = summary.sentiment?.neutral ?? 0
    const total = positive + negative + neutral
    
    return {
      positive,
      negative,
      neutral,
      total,
      positivePercent: total > 0 ? Math.round((positive / total) * 100) : 0,
      neutralPercent: total > 0 ? Math.round((neutral / total) * 100) : 0,
      negativePercent: total > 0 ? Math.round((negative / total) * 100) : 0,
    }
  }, [summary.sentiment])

  // Get max for chart scaling with safe fallback
  const chartScaling = useMemo(() => {
    if (callsByDate.length === 0) {
      return { maxCount: 1, maxDuration: 1, maxCost: 1 }
    }
    return {
      maxCount: Math.max(...callsByDate.map((d) => d.count), 1),
      maxDuration: Math.max(...callsByDate.map((d) => d.duration / 60), 1),
      maxCost: Math.max(...callsByDate.map((d) => d.cost), 1),
    }
  }, [callsByDate])
  
  const { maxCount, maxDuration, maxCost } = chartScaling

  // SVG gauge calculations (these are derived values, not hooks)
  const circumference = 2 * Math.PI * 40
  const positiveArc = (sentimentData.positivePercent / 100) * circumference
  const neutralArc = (sentimentData.neutralPercent / 100) * circumference
  const negativeArc = (sentimentData.negativePercent / 100) * circumference

  // Early returns for loading and error states (AFTER all hooks)
  if (isLoading) {
    return (
      <div className="space-y-6">
        {/* Page Header Skeleton */}
        <div className="page-header">
          <div>
            <Skeleton className="h-8 w-32 mb-2" />
            <Skeleton className="h-4 w-64" />
          </div>
          <Skeleton className="h-10 w-32" />
        </div>

        {/* Filters Skeleton */}
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
              <Skeleton className="h-10 w-44" />
              <Skeleton className="h-10 w-48" />
            </div>
          </CardContent>
        </Card>

        {/* Stats Cards Skeleton */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Card key={i} className="p-4">
              <div className="flex items-center justify-between">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-8 w-24" />
                </div>
                <Skeleton className="h-10 w-10 rounded-full" />
              </div>
              <Skeleton className="h-4 w-32 mt-3" />
            </Card>
          ))}
        </div>

        {/* Charts Row 1 Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <Skeleton className="h-5 w-32" />
                <Skeleton className="h-8 w-40" />
              </div>
            </CardHeader>
            <CardContent>
              <div className="flex items-end gap-1 h-[200px] pt-8">
                {[1, 2, 3, 4, 5, 6, 7].map((i) => (
                  <div key={i} className="flex-1 flex flex-col items-center justify-end h-full">
                    <Skeleton className="w-6 rounded-t-sm" style={{ height: `${Math.random() * 60 + 20}%` }} />
                    <Skeleton className="h-3 w-8 mt-2" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-28" />
            </CardHeader>
            <CardContent>
              <div className="h-72 flex items-center justify-center gap-8">
                <Skeleton className="w-40 h-40 rounded-full" />
                <div className="space-y-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="w-3 h-3 rounded-full" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <div className="flex items-center gap-3">
                    <Skeleton className="w-3 h-3 rounded-full" />
                    <Skeleton className="h-4 w-20" />
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 2 Skeleton */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-44" />
            </CardHeader>
            <CardContent>
              <div className="h-72 flex flex-col justify-center gap-4 px-4">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="h-6 flex-1 rounded-md" />
                    <Skeleton className="h-4 w-8" />
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <Skeleton className="h-5 w-36" />
            </CardHeader>
            <CardContent>
              <div className="h-72 flex items-center justify-center gap-8">
                <Skeleton className="w-40 h-40 rounded-full" />
                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center gap-3">
                      <Skeleton className="w-3 h-3 rounded-full" />
                      <Skeleton className="h-4 w-24" />
                    </div>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Agent Table Skeleton */}
        <Card>
          <CardHeader className="pb-2">
            <Skeleton className="h-5 w-48" />
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex gap-4 pb-2 border-b">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <Skeleton key={i} className="h-4 flex-1" />
                ))}
              </div>
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex gap-4 py-2">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <Skeleton key={i} className="h-4 flex-1" />
                  ))}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (error) {
    return (
      <div className="space-y-6">
        <div className="page-header">
          <div>
            <h1 className="page-title">Analytics</h1>
            <p className="text-muted-foreground mt-1">
              Track and analyze your voice agent performance.
            </p>
          </div>
        </div>
        <Card className="bg-destructive/10 border-destructive/20">
          <CardContent className="p-4">
            <p className="text-destructive">Failed to load analytics data. Please try again.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  // Export to PDF with charts
  const handleExportPDF = async () => {
    try {
      setIsExporting(true)

      // Import jsPDF and autotable dynamically
      const { jsPDF } = await import("jspdf")
      const autoTableModule = await import("jspdf-autotable")
      const autoTable = autoTableModule.default

      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      })

      const pageWidth = doc.internal.pageSize.getWidth()
      const selectedAgentName = selectedAgent === "all" 
        ? "All Agents" 
        : agents.find((a) => a.id === selectedAgent)?.name || "Unknown"

      // ========== Helper: Create professional bar chart using Canvas ==========
      const createBarChartImage = (
        data: { label: string; value: number }[],
        title: string,
        color: string,
        gradientEnd: string
      ): string => {
        const canvas = document.createElement("canvas")
        const width = 800
        const height = 300
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext("2d")!

        // Background
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(0, 0, width, height)

        const padding = { top: 50, right: 30, bottom: 60, left: 60 }
        const chartWidth = width - padding.left - padding.right
        const chartHeight = height - padding.top - padding.bottom
        const maxValue = Math.max(...data.map((d) => d.value), 1)

        // Title
        ctx.fillStyle = "#1f2937"
        ctx.font = "bold 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        ctx.fillText(title, padding.left, 30)

        // Grid lines
        ctx.strokeStyle = "#e5e7eb"
        ctx.lineWidth = 1
        const gridLines = 5
        for (let i = 0; i <= gridLines; i++) {
          const y = padding.top + (chartHeight / gridLines) * i
          ctx.beginPath()
          ctx.moveTo(padding.left, y)
          ctx.lineTo(width - padding.right, y)
          ctx.stroke()

          // Y-axis labels
          const value = Math.round(maxValue - (maxValue / gridLines) * i)
          ctx.fillStyle = "#6b7280"
          ctx.font = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          ctx.textAlign = "right"
          ctx.fillText(String(value), padding.left - 10, y + 4)
        }

        // Draw bars
        const barCount = data.length
        const barGap = 8
        const barWidth = Math.min((chartWidth - barGap * (barCount + 1)) / barCount, 50)
        const totalBarsWidth = barCount * barWidth + (barCount - 1) * barGap
        const startX = padding.left + (chartWidth - totalBarsWidth) / 2

        data.forEach((item, index) => {
          const barHeight = (item.value / maxValue) * chartHeight
          const x = startX + index * (barWidth + barGap)
          const y = padding.top + chartHeight - barHeight

          // Bar gradient
          const gradient = ctx.createLinearGradient(x, y, x, y + barHeight)
          gradient.addColorStop(0, color)
          gradient.addColorStop(1, gradientEnd)

          // Shadow
          ctx.shadowColor = "rgba(0,0,0,0.1)"
          ctx.shadowBlur = 4
          ctx.shadowOffsetY = 2

          // Rounded rectangle
          const radius = Math.min(barWidth / 4, 6)
          ctx.beginPath()
          ctx.moveTo(x + radius, y)
          ctx.lineTo(x + barWidth - radius, y)
          ctx.quadraticCurveTo(x + barWidth, y, x + barWidth, y + radius)
          ctx.lineTo(x + barWidth, y + barHeight)
          ctx.lineTo(x, y + barHeight)
          ctx.lineTo(x, y + radius)
          ctx.quadraticCurveTo(x, y, x + radius, y)
          ctx.closePath()
          ctx.fillStyle = gradient
          ctx.fill()

          // Reset shadow
          ctx.shadowColor = "transparent"
          ctx.shadowBlur = 0
          ctx.shadowOffsetY = 0

          // Value on top
          ctx.fillStyle = "#374151"
          ctx.font = "bold 11px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          ctx.textAlign = "center"
          const displayValue = item.value % 1 === 0 ? String(item.value) : item.value.toFixed(2)
          ctx.fillText(displayValue, x + barWidth / 2, y - 8)

          // Label below
          ctx.fillStyle = "#6b7280"
          ctx.font = "11px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          ctx.save()
          ctx.translate(x + barWidth / 2, height - padding.bottom + 15)
          ctx.rotate(-0.4) // Slight angle for readability
          ctx.textAlign = "right"
          const label = item.label.length > 10 ? item.label.slice(0, 9) + "…" : item.label
          ctx.fillText(label, 0, 0)
          ctx.restore()
        })

        // X and Y axis lines
        ctx.strokeStyle = "#d1d5db"
        ctx.lineWidth = 2
        ctx.beginPath()
        ctx.moveTo(padding.left, padding.top)
        ctx.lineTo(padding.left, height - padding.bottom)
        ctx.lineTo(width - padding.right, height - padding.bottom)
        ctx.stroke()

        return canvas.toDataURL("image/png")
      }

      // ========== Helper: Create donut chart using Canvas ==========
      const createDonutChartImage = (
        data: { label: string; value: number; color: string }[],
        title: string
      ): string => {
        const canvas = document.createElement("canvas")
        const size = 280
        canvas.width = size
        canvas.height = size + 80 // Extra space for legend
        const ctx = canvas.getContext("2d")!

        // Background
        ctx.fillStyle = "#ffffff"
        ctx.fillRect(0, 0, canvas.width, canvas.height)

        const centerX = size / 2
        const centerY = size / 2
        const outerRadius = 90
        const innerRadius = 55
        const total = data.reduce((sum, d) => sum + d.value, 0)

        if (total === 0) return canvas.toDataURL("image/png")

        // Title
        ctx.fillStyle = "#1f2937"
        ctx.font = "bold 14px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        ctx.textAlign = "center"
        ctx.fillText(title, centerX, 20)

        let currentAngle = -Math.PI / 2

        // Draw slices
        data.forEach((item) => {
          if (item.value === 0) return
          const sliceAngle = (item.value / total) * 2 * Math.PI

          ctx.beginPath()
          ctx.arc(centerX, centerY, outerRadius, currentAngle, currentAngle + sliceAngle)
          ctx.arc(centerX, centerY, innerRadius, currentAngle + sliceAngle, currentAngle, true)
          ctx.closePath()
          ctx.fillStyle = item.color
          ctx.fill()

          // Add subtle shadow between slices
          ctx.strokeStyle = "#ffffff"
          ctx.lineWidth = 2
          ctx.stroke()

          currentAngle += sliceAngle
        })

        // Center text
        ctx.fillStyle = "#1f2937"
        ctx.font = "bold 24px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        ctx.textAlign = "center"
        ctx.textBaseline = "middle"
        ctx.fillText(String(total), centerX, centerY - 8)
        ctx.font = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
        ctx.fillStyle = "#6b7280"
        ctx.fillText("Total", centerX, centerY + 12)

        // Legend
        let legendY = size + 10
        const legendX = 20
        data.forEach((item, i) => {
          if (item.value === 0) return
          const percent = Math.round((item.value / total) * 100)

          // Color box
          ctx.fillStyle = item.color
          ctx.beginPath()
          ctx.arc(legendX + 6, legendY + 6, 6, 0, Math.PI * 2)
          ctx.fill()

          // Label
          ctx.fillStyle = "#374151"
          ctx.font = "12px -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
          ctx.textAlign = "left"
          ctx.textBaseline = "middle"
          ctx.fillText(`${item.label}: ${item.value} (${percent}%)`, legendX + 18, legendY + 6)

          legendY += 22
        })

        return canvas.toDataURL("image/png")
      }

      // ========== PAGE 1: Summary & Stats ==========
      
      // Title
      doc.setFontSize(22)
      doc.setTextColor(59, 130, 246)
      doc.text("Analytics Report", 14, 20)

      // Subtitle / metadata
      doc.setFontSize(10)
      doc.setTextColor(100)
      doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 28)
      doc.text(`Agent: ${selectedAgentName}`, 14, 34)

      let yPosition = 44

      // Summary Statistics Table
      doc.setTextColor(0)
      doc.setFontSize(12)
      doc.setFont("helvetica", "bold")
      doc.text("Summary Statistics", 14, yPosition)
      yPosition += 6

      const statsData = [
        ["Total Calls", summary.total_calls.toLocaleString()],
        ["Completed Calls", summary.completed_calls.toLocaleString()],
        ["Success Rate", `${summary.success_rate.toFixed(1)}%`],
        ["Total Duration", formatDurationShort(summary.total_minutes * 60)],
        ["Total Cost", `$${summary.total_cost.toFixed(2)}`],
        ["Avg Cost/Call", `$${summary.avg_cost_per_call.toFixed(2)}`],
      ]

      autoTable(doc, {
        startY: yPosition,
        head: [["Metric", "Value"]],
        body: statsData,
        theme: "striped",
        headStyles: { fillColor: [59, 130, 246], textColor: 255, fontSize: 9 },
        styles: { fontSize: 9, cellPadding: 2 },
        columnStyles: { 0: { fontStyle: "bold" } },
        margin: { left: 14, right: pageWidth / 2 + 10 },
        tableWidth: 70,
      })

      // Sentiment Donut Chart (right side of page 1)
      const sentimentChartData = [
        { label: "Positive", value: sentimentData.positive, color: "#22c55e" },
        { label: "Neutral", value: sentimentData.neutral, color: "#fbbf24" },
        { label: "Negative", value: sentimentData.negative, color: "#ef4444" },
      ]
      const donutImg = createDonutChartImage(sentimentChartData, "Sentiment Distribution")
      doc.addImage(donutImg, "PNG", pageWidth - 75, 42, 60, 72)

      yPosition = (doc as any).lastAutoTable.finalY + 15

      // ========== Agent Performance Section ==========
      if (agents.length > 0) {
        doc.setFontSize(12)
        doc.setFont("helvetica", "bold")
        doc.setTextColor(0)
        doc.text("Agent Performance", 14, yPosition)
        yPosition += 6

        const agentTableData = agents.map((agent) => [
          agent.name,
          agent.total_calls.toLocaleString(),
          agent.completed_calls.toLocaleString(),
          `${agent.success_rate.toFixed(1)}%`,
          formatDurationShort(agent.total_minutes * 60),
          `$${agent.total_cost.toFixed(2)}`,
        ])

        autoTable(doc, {
          startY: yPosition,
          head: [["Agent", "Total", "Completed", "Success", "Duration", "Cost"]],
          body: agentTableData,
          theme: "striped",
          headStyles: { fillColor: [147, 51, 234], textColor: 255, fontSize: 8 },
          styles: { fontSize: 8, cellPadding: 2 },
          margin: { left: 14, right: 14 },
        })

        yPosition = (doc as any).lastAutoTable.finalY + 15

        // Agent Calls Bar Chart
        if (agents.length <= 10) {
          const agentChartData = agents.map((agent) => ({
            label: agent.name,
            value: agent.total_calls,
          }))
          
          if (yPosition > 200) {
            doc.addPage()
            yPosition = 20
          }
          
          const agentBarImg = createBarChartImage(agentChartData, "Calls by Agent", "#9333ea", "#c084fc")
          doc.addImage(agentBarImg, "PNG", 14, yPosition, pageWidth - 28, 60)
          yPosition += 75
        }
      }

      // ========== PAGE 2: Trends & Charts ==========
      if (callsByDate.length > 0) {
        doc.addPage()
        yPosition = 20

        doc.setFontSize(16)
        doc.setFont("helvetica", "bold")
        doc.setTextColor(59, 130, 246)
        doc.text("Daily Trends", 14, yPosition)
        yPosition += 15

        // Prepare chart data (limit to last 14 days for readability)
        const chartData = callsByDate.slice(-14)

        // Daily Call Volume Chart
        const callsChartData = chartData.map((day) => ({
          label: day.label.slice(5), // Remove year part for shorter labels
          value: day.count,
        }))
        const callsBarImg = createBarChartImage(callsChartData, "Daily Call Volume", "#3b82f6", "#93c5fd")
        doc.addImage(callsBarImg, "PNG", 14, yPosition, pageWidth - 28, 70)
        yPosition += 85

        // Daily Cost Chart
        const costChartData = chartData.map((day) => ({
          label: day.label.slice(5),
          value: Math.round(day.cost * 100) / 100,
        }))
        const costBarImg = createBarChartImage(costChartData, "Daily Cost ($)", "#22c55e", "#86efac")
        doc.addImage(costBarImg, "PNG", 14, yPosition, pageWidth - 28, 70)
        yPosition += 85

        // Daily Duration Chart
        const durationChartData = chartData.map((day) => ({
          label: day.label.slice(5),
          value: Math.round(day.duration / 60), // Convert to minutes
        }))
        const durationBarImg = createBarChartImage(durationChartData, "Daily Duration (min)", "#fb923c", "#fed7aa")
        doc.addImage(durationBarImg, "PNG", 14, yPosition, pageWidth - 28, 70)
        yPosition += 85

        // Trends table on a new page if needed
        if (yPosition > 180) {
          doc.addPage()
          yPosition = 20
        }

        doc.setFontSize(12)
        doc.setFont("helvetica", "bold")
        doc.setTextColor(0)
        doc.text("Detailed Daily Data", 14, yPosition)
        yPosition += 6

        const trendsTableData = callsByDate.map((day) => [
          day.label,
          day.count.toLocaleString(),
          formatDurationShort(day.duration),
          `$${day.cost.toFixed(2)}`,
        ])

        autoTable(doc, {
          startY: yPosition,
          head: [["Date", "Calls", "Duration", "Cost"]],
          body: trendsTableData,
          theme: "striped",
          headStyles: { fillColor: [251, 146, 60], textColor: 255, fontSize: 9 },
          styles: { fontSize: 8, cellPadding: 2 },
          margin: { left: 14, right: 14 },
          tableWidth: 120,
        })
      }

      // Footer on all pages
      const pageCount = doc.getNumberOfPages()
      for (let i = 1; i <= pageCount; i++) {
        doc.setPage(i)
        doc.setFontSize(8)
        doc.setTextColor(150)
        doc.text(
          `Page ${i} of ${pageCount}`,
          pageWidth - 25,
          doc.internal.pageSize.getHeight() - 10
        )
      }

      // Save PDF
      doc.save(`analytics-${selectedAgentName.replace(/\s+/g, "-")}-${Date.now()}.pdf`)

      showSuccess("Analytics exported to PDF successfully")
    } catch (error) {
      console.error("PDF export error:", error)
      showError("Failed to export PDF")
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <TooltipProvider delayDuration={0}>
      <div className="space-y-6">
        {/* Page Header */}
        <div className="page-header">
          <div>
            <h1 className="page-title">Analytics</h1>
            <p className="text-muted-foreground mt-1">
              Track and analyze your voice agent performance.
            </p>
          </div>
          <Button 
            variant="outline"
            onClick={handleExportPDF}
            disabled={isExporting}
          >
            {isExporting ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Exporting...
              </>
            ) : (
              <>
                <Download className="mr-2 h-4 w-4" />
                Export PDF
              </>
            )}
          </Button>
        </div>

      {/* Filters Row */}
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-col md:flex-row items-start md:items-center gap-4">
            {/* Date Range */}
            <Select value={dateRange} onValueChange={setDateRange}>
              <SelectTrigger className="w-full md:w-44">
                <Calendar className="mr-2 h-4 w-4" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="1">Today</SelectItem>
                <SelectItem value="7">Last 7 days</SelectItem>
                <SelectItem value="30">Last 30 days</SelectItem>
                <SelectItem value="all">All time</SelectItem>
              </SelectContent>
            </Select>

            {/* Agent Filter */}
            <Select value={selectedAgent} onValueChange={setSelectedAgent}>
              <SelectTrigger className="w-full md:w-48">
                <SelectValue placeholder="All Agents" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Agents</SelectItem>
                {agents.map((agent) => (
                  <SelectItem key={agent.id} value={agent.id}>
                    {agent.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

          </div>
        </CardContent>
      </Card>

      {/* Tabs for Overview and Post Call Analysis */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "overview" | "post-call-analysis")}>
        <TabsList className="grid w-full max-w-md grid-cols-2 mb-6">
          <TabsTrigger value="overview" className="flex items-center gap-2 py-2.5">
            <BarChart3 className="w-4 h-4" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="post-call-analysis" className="flex items-center gap-2 py-2.5">
            <Database className="w-4 h-4" />
            Post Call Analysis
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-0">
      {/* Analytics Content */}
      <div className="space-y-6">
        {/* Stats Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Calls */}
          <Card className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="stat-label">Total Calls</p>
                <p className="stat-value">{summary.total_calls.toLocaleString()}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                <Phone className="w-5 h-5 text-primary" />
              </div>
            </div>
            <div className="stat-trend positive">
              <TrendingUp className="w-3 h-3" />
              <span>Real-time data</span>
            </div>
          </Card>

          {/* Total Duration */}
          <Card className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="stat-label">Total Duration</p>
                <p className="stat-value">{formatDurationShort(summary.total_minutes * 60)}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-cyan-500/10 flex items-center justify-center">
                <Clock className="w-5 h-5 text-cyan-600" />
              </div>
            </div>
            <div className="stat-trend positive">
              <TrendingUp className="w-3 h-3" />
              <span>{summary.total_minutes.toLocaleString()} minutes</span>
            </div>
          </Card>

          {/* Avg Cost/Call */}
          <Card className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="stat-label">Avg Cost/Call</p>
                <p className="stat-value">${summary.avg_cost_per_call.toFixed(2)}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center">
                <DollarSign className="w-5 h-5 text-amber-600" />
              </div>
            </div>
            <div className="stat-trend positive">
              <TrendingDown className="w-3 h-3" />
              <span>Total: ${summary.total_cost.toFixed(2)}</span>
            </div>
          </Card>

          {/* Success Rate */}
          <Card className="stat-card">
            <div className="flex items-center justify-between">
              <div>
                <p className="stat-label">Success Rate</p>
                <p className="stat-value">{summary.success_rate.toFixed(1)}%</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
            </div>
            <div className="stat-trend positive">
              <TrendingUp className="w-3 h-3" />
              <span>{summary.completed_calls} completed</span>
            </div>
          </Card>
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Calls Over Time */}
          <Card>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Calls Over Time</CardTitle>
                <div className="flex gap-1 p-1 bg-muted rounded-lg">
                  {(["calls", "duration", "cost"] as const).map((type) => (
                    <button
                      key={type}
                      onClick={() => setChartType(type)}
                      className={cn(
                        "px-3 py-1 text-xs font-medium rounded-md transition-colors capitalize",
                        chartType === type
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {/* Simple CSS-based chart visualization */}
              <div className="pt-8 pb-2 overflow-x-auto overflow-y-visible">
                {callsByDate.length > 0 ? (
                  <div className="flex items-end gap-1 relative" style={{ height: "200px" }}>
                    {callsByDate.map((day, idx) => {
                      const value = chartType === "calls" ? day.count : chartType === "duration" ? day.duration / 60 : day.cost
                      const maxVal = chartType === "calls" ? maxCount : chartType === "duration" ? maxDuration : maxCost
                      const heightPercent = maxVal > 0 ? (value / maxVal) * 100 : 0
                      const barHeight = Math.max(heightPercent, value > 0 ? 5 : 0)
                      
                      return (
                        <div 
                          key={`${day.label}-${idx}`} 
                          className="flex-1 min-w-[28px] flex flex-col items-center justify-end h-full"
                        >
                          {/* Bar container */}
                          <div className="relative w-full flex justify-center group" style={{ height: `${barHeight}%` }}>
                            {/* The actual bar */}
                            <div 
                              className="w-6 bg-primary rounded-t-sm cursor-pointer hover:bg-primary/80 transition-colors"
                              style={{ height: "100%" }}
                            />
                            {/* Tooltip on hover - positioned above bar */}
                            <div className="absolute bottom-full mb-1 left-1/2 -translate-x-1/2 bg-foreground text-background text-xs px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition-opacity whitespace-nowrap z-20 pointer-events-none">
                              {chartType === "calls" && day.count}
                              {chartType === "duration" && `${Math.round(day.duration / 60)}m`}
                              {chartType === "cost" && `$${day.cost.toFixed(2)}`}
                            </div>
                          </div>
                          {/* Date label */}
                          <span className="text-[10px] text-muted-foreground whitespace-nowrap mt-2">{day.displayLabel}</span>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="h-[200px] flex items-center justify-center text-muted-foreground">
                    No data available
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Call Outcomes */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Call Outcomes</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-72 flex items-center justify-center gap-8">
                {/* Donut Chart */}
                <div className="relative w-40 h-40">
                  <svg className="w-40 h-40 transform -rotate-90" viewBox="0 0 100 100">
                    {/* Background */}
                    <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--muted))" strokeWidth="12" />
                    {/* Completed */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="hsl(142, 76%, 36%)"
                      strokeWidth="12"
                      strokeDasharray={`${(summary.completed_calls / (summary.total_calls || 1)) * 251.2} 251.2`}
                      strokeLinecap="round"
                    />
                    {/* No Answer (assuming some calls didn't complete) */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="hsl(215, 16%, 47%)"
                      strokeWidth="12"
                      strokeDasharray={`${((summary.total_calls - summary.completed_calls) / (summary.total_calls || 1)) * 251.2} 251.2`}
                      strokeDashoffset={`-${(summary.completed_calls / (summary.total_calls || 1)) * 251.2}`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <p className="text-2xl font-bold">{summary.total_calls}</p>
                      <p className="text-xs text-muted-foreground">Total</p>
                    </div>
                  </div>
                </div>

                {/* Legend */}
                <div className="space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="w-3 h-3 rounded-full bg-green-500" />
                    <div>
                      <p className="text-sm font-medium">Completed</p>
                      <p className="text-xs text-muted-foreground">{summary.completed_calls} ({Math.round((summary.completed_calls / (summary.total_calls || 1)) * 100)}%)</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="w-3 h-3 rounded-full bg-slate-400" />
                    <div>
                      <p className="text-sm font-medium">Other</p>
                      <p className="text-xs text-muted-foreground">{summary.total_calls - summary.completed_calls} ({Math.round(((summary.total_calls - summary.completed_calls) / (summary.total_calls || 1)) * 100)}%)</p>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Duration Distribution */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Call Duration Distribution</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-72 flex flex-col justify-center gap-4 px-4 relative">
                {Object.entries(durationDistribution).map(([bucket, count]) => {
                  const total = Object.values(durationDistribution).reduce((sum, c) => sum + c, 0)
                  const percentage = total > 0 ? (count / total) * 100 : 0
                  const colors: Record<string, string> = {
                    "0-1 min": "bg-blue-500",
                    "1-2 min": "bg-cyan-500",
                    "2-5 min": "bg-green-500",
                    "5-10 min": "bg-amber-500",
                    "10+ min": "bg-purple-500",
                  }
                  return (
                    <div key={bucket} className="flex items-center gap-3">
                      <span className="text-sm text-muted-foreground w-20 shrink-0">{bucket}</span>
                      <div className="flex-1 h-6 bg-muted rounded-md overflow-hidden relative group">
                        <div
                          className={cn("h-full rounded-md transition-all", colors[bucket] || "bg-primary")}
                          style={{ width: `${Math.max(percentage, percentage > 0 ? 2 : 0)}%` }}
                        />
                        <div className="absolute inset-0 flex items-center justify-end pr-2 opacity-0 group-hover:opacity-100 transition-opacity">
                          <span className="text-xs font-medium bg-background/80 px-1 rounded">
                            {count} ({percentage.toFixed(1)}%)
                          </span>
                        </div>
                      </div>
                      <span className="text-sm font-medium w-12 text-right">{count}</span>
                    </div>
                  )
                })}
                {Object.values(durationDistribution).reduce((sum, c) => sum + c, 0) === 0 && (
                  <div className="absolute inset-0 flex items-center justify-center text-muted-foreground pointer-events-none">
                    No call data available
                  </div>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Sentiment Analysis */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Sentiment Analysis</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="h-72 flex items-center justify-center gap-8">
                {/* Sentiment Gauge */}
                <div className="relative w-40 h-40">
                  <svg className="w-40 h-40 transform -rotate-90" viewBox="0 0 100 100">
                    {/* Background circle */}
                    <circle cx="50" cy="50" r="40" fill="none" stroke="hsl(var(--muted))" strokeWidth="12" />
                    {/* Positive segment */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="hsl(142, 76%, 36%)"
                      strokeWidth="12"
                      strokeDasharray={`${positiveArc} ${circumference}`}
                      strokeLinecap="round"
                    />
                    {/* Neutral segment */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="hsl(38, 92%, 50%)"
                      strokeWidth="12"
                      strokeDasharray={`${neutralArc} ${circumference}`}
                      strokeDashoffset={`-${positiveArc}`}
                      strokeLinecap="round"
                    />
                    {/* Negative segment */}
                    <circle
                      cx="50"
                      cy="50"
                      r="40"
                      fill="none"
                      stroke="hsl(0, 84%, 60%)"
                      strokeWidth="12"
                      strokeDasharray={`${negativeArc} ${circumference}`}
                      strokeDashoffset={`-${positiveArc + neutralArc}`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="text-center">
                      <p className="text-2xl font-bold">{summary.avg_sentiment_score}%</p>
                      <p className="text-xs text-muted-foreground">Avg Score</p>
                    </div>
                  </div>
                </div>

                {/* Legend with Tooltips */}
                <div className="space-y-3">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="flex items-center gap-3 cursor-help">
                        <div className="w-3 h-3 rounded-full bg-green-500" />
                        <div>
                          <p className="text-sm font-medium">Positive</p>
                          <p className="text-xs text-muted-foreground">{sentimentData.positivePercent}% ({sentimentData.positive})</p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Positive sentiment indicates satisfied customers</p>
                    </TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="flex items-center gap-3 cursor-help">
                        <div className="w-3 h-3 rounded-full bg-amber-500" />
                        <div>
                          <p className="text-sm font-medium">Neutral</p>
                          <p className="text-xs text-muted-foreground">{sentimentData.neutralPercent}% ({sentimentData.neutral})</p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Neutral sentiment indicates neither positive nor negative response</p>
                    </TooltipContent>
                  </Tooltip>

                  <Tooltip>
                    <TooltipTrigger asChild>
                      <div className="flex items-center gap-3 cursor-help">
                        <div className="w-3 h-3 rounded-full bg-red-500" />
                        <div>
                          <p className="text-sm font-medium">Negative</p>
                          <p className="text-xs text-muted-foreground">{sentimentData.negativePercent}% ({sentimentData.negative})</p>
                        </div>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p>Negative sentiment indicates dissatisfied customers</p>
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Agent Performance Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">
            Agent Performance Summary
            {selectedAgent !== "all" && filteredAgents.length > 0 && (
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                (Filtered: {filteredAgents[0]?.name})
              </span>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {filteredAgents.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>{agents.length === 0 ? "No agents configured yet" : "No data for selected agent"}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Agent Name</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Total Calls</TableHead>
                  <TableHead>Success Rate</TableHead>
                  <TableHead>Sentiments</TableHead>
                  <TableHead>Total Cost</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredAgents.map((agent) => {
                  // Safe access to sentiment data with defaults
                  const agentSentiment = agent.sentiment ?? { positive: 0, negative: 0, neutral: 0 }
                  const totalSentiment = agentSentiment.positive + agentSentiment.negative + agentSentiment.neutral
                  
                  return (
                    <TableRow key={agent.id}>
                      <TableCell className="font-medium">{agent.name}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="capitalize">
                          {agent.provider}
                        </Badge>
                      </TableCell>
                      <TableCell>{agent.total_calls}</TableCell>
                      <TableCell>
                        <span className={(agent.success_rate ?? 0) >= 80 ? "text-green-600" : "text-amber-600"}>
                          {(agent.success_rate ?? 0).toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell>
                        {totalSentiment > 0 ? (
                          <span className="flex items-center gap-2">
                            {agentSentiment.positive > 0 && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="inline-flex items-center gap-1 text-green-600 cursor-help">
                                    <Smile className="w-4 h-4" />
                                    {agentSentiment.positive}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Positive sentiment calls</p>
                                </TooltipContent>
                              </Tooltip>
                            )}
                            {agentSentiment.neutral > 0 && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="inline-flex items-center gap-1 text-amber-600 cursor-help">
                                    <Meh className="w-4 h-4" />
                                    {agentSentiment.neutral}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Neutral sentiment calls</p>
                                </TooltipContent>
                              </Tooltip>
                            )}
                            {agentSentiment.negative > 0 && (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <span className="inline-flex items-center gap-1 text-red-600 cursor-help">
                                    <Frown className="w-4 h-4" />
                                    {agentSentiment.negative}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Negative sentiment calls</p>
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">N/A</span>
                        )}
                      </TableCell>
                      <TableCell>${(agent.total_cost ?? 0).toFixed(2)}</TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="post-call-analysis" className="mt-0">
          <StructuredDataPanel 
            data={postCallAnalysis} 
            totalCalls={summary.total_calls} 
          />
        </TabsContent>
      </Tabs>
    </div>
    </TooltipProvider>
  )
}
