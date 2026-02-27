"use client"

import { useState } from "react"
import { useRouter, useParams } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  CheckCircle2,
  XCircle,
  Database,
  FileText,
  Target,
  HelpCircle,
  ChevronRight,
  Calendar,
  Trash2,
  Loader2,
  Smile,
  Meh,
  Frown,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import type { CallWithAnalysis, PostCallAnalysisData } from "@/lib/hooks/use-workspace-analytics"

interface StructuredDataPanelProps {
  data: PostCallAnalysisData | null | undefined
  totalCalls: number
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return "0s"
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (mins === 0) return `${secs}s`
  return `${mins}m ${secs}s`
}

export function StructuredDataPanel({ data, totalCalls }: StructuredDataPanelProps) {
  const router = useRouter()
  const params = useParams()
  const queryClient = useQueryClient()
  const workspaceSlug = params.workspaceSlug as string
  
  const [deleteCallId, setDeleteCallId] = useState<string | null>(null)
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)

  const calls_with_structured_data = data?.calls_with_structured_data ?? 0
  const calls_with_analysis_data = data?.calls_with_analysis_data ?? 0
  const call_success_stats = data?.call_success_stats ?? { successful: 0, failed: 0, success_rate: null }
  const provider_breakdown = data?.provider_breakdown ?? {}
  const calls = data?.calls ?? []

  const hasProviderData = Object.keys(provider_breakdown).length > 0

  const structuredDataPercent = totalCalls > 0 
    ? Math.round((calls_with_structured_data / totalCalls) * 100) 
    : 0
  const analysisDataPercent = totalCalls > 0 
    ? Math.round((calls_with_analysis_data / totalCalls) * 100) 
    : 0

  const deleteMutation = useMutation({
    mutationFn: async (callId: string) => {
      const response = await fetch(`/api/w/${workspaceSlug}/calls/${callId}`, {
        method: "DELETE",
      })
      if (!response.ok) {
        throw new Error("Failed to delete call")
      }
      return response.json()
    },
    onSuccess: () => {
      toast.success("Call deleted successfully")
      queryClient.invalidateQueries({ queryKey: ["workspace-analytics"] })
      setDeleteCallId(null)
    },
    onError: () => {
      toast.error("Failed to delete call")
    },
  })

  const handleCallClick = (call: CallWithAnalysis) => {
    router.push(`/w/${workspaceSlug}/analytics/call/${call.id}`)
  }

  const handleDeleteClick = (e: React.MouseEvent, callId: string) => {
    e.stopPropagation()
    setDeleteCallId(callId)
    setIsDeleteDialogOpen(true)
  }

  const handleConfirmDelete = () => {
    if (deleteCallId) {
      deleteMutation.mutate(deleteCallId)
    }
    setIsDeleteDialogOpen(false)
  }

  return (
    <div className="space-y-6">
      {/* Post-Call Analysis Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Structured Data Coverage */}
        <Card className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <p className="stat-label">Structured Data</p>
              <p className="stat-value">{calls_with_structured_data}</p>
            </div>
            <div className="w-10 h-10 rounded-full bg-purple-500/10 flex items-center justify-center">
              <Database className="w-5 h-5 text-purple-600" />
            </div>
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            {structuredDataPercent}% of calls have extracted data
          </div>
        </Card>

        {/* Analysis Data Coverage */}
        <Card className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <p className="stat-label">Call Analysis</p>
              <p className="stat-value">{calls_with_analysis_data}</p>
            </div>
            <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center">
              <FileText className="w-5 h-5 text-blue-600" />
            </div>
          </div>
          <div className="mt-2 text-sm text-muted-foreground">
            {analysisDataPercent}% of calls analyzed
          </div>
        </Card>

        {/* Call Success Rate */}
        <Card className="stat-card">
          <div className="flex items-center justify-between">
            <div>
              <p className="stat-label">Goal Achievement</p>
              <p className="stat-value">
                {call_success_stats.success_rate !== null 
                  ? `${call_success_stats.success_rate.toFixed(1)}%` 
                  : "N/A"}
              </p>
            </div>
            <div className="w-10 h-10 rounded-full bg-green-500/10 flex items-center justify-center">
              <Target className="w-5 h-5 text-green-600" />
            </div>
          </div>
          <div className="mt-2 flex items-center gap-3 text-sm">
            <span className="flex items-center gap-1 text-green-600">
              <CheckCircle2 className="w-3 h-3" />
              {call_success_stats.successful}
            </span>
            <span className="flex items-center gap-1 text-red-600">
              <XCircle className="w-3 h-3" />
              {call_success_stats.failed}
            </span>
          </div>
        </Card>

        {/* Provider Breakdown */}
        <Card className="stat-card">
          <div className="flex items-center justify-between mb-2">
            <p className="stat-label">By Provider</p>
            <Tooltip>
              <TooltipTrigger>
                <HelpCircle className="w-4 h-4 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent>
                <p>Distribution of calls by AI provider</p>
              </TooltipContent>
            </Tooltip>
          </div>
          <div className="space-y-2">
            {hasProviderData ? (
              Object.entries(provider_breakdown).map(([provider, count]) => {
                const percent = totalCalls > 0 ? Math.round((count / totalCalls) * 100) : 0
                const providerColors: Record<string, string> = {
                  vapi: "bg-blue-500",
                  retell: "bg-purple-500",
                  inspra: "bg-green-500",
                }
                return (
                  <div key={provider} className="flex items-center gap-2">
                    <Badge 
                      variant="secondary" 
                      className={cn(
                        "capitalize text-xs",
                        provider === "vapi" && "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
                        provider === "retell" && "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
                        provider === "inspra" && "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400",
                      )}
                    >
                      {provider}
                    </Badge>
                    <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                      <div 
                        className={cn("h-full rounded-full", providerColors[provider] || "bg-gray-500")}
                        style={{ width: `${percent}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground w-16 text-right">
                      {count} ({percent}%)
                    </span>
                  </div>
                )
              })
            ) : (
              <p className="text-xs text-muted-foreground">No calls yet</p>
            )}
          </div>
        </Card>
      </div>

      {/* All Calls Table */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Database className="w-4 h-4" />
            All Calls
            {calls.length > 0 && (
              <Badge variant="outline" className="ml-2">{calls.length} calls</Badge>
            )}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground mb-4">
            Click on a call to view its details, extracted data, and analysis
          </p>
          {calls.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date & Time</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Caller</TableHead>
                  <TableHead className="text-center">Duration</TableHead>
                  <TableHead className="text-center">Sentiment</TableHead>
                  <TableHead className="text-center">Goal</TableHead>
                  <TableHead className="text-center">Data</TableHead>
                  <TableHead className="text-center w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {calls.map((call) => {
                  const hasStructuredData = call.structured_data && Object.keys(call.structured_data).length > 0
                  const fieldCount = hasStructuredData ? Object.keys(call.structured_data!).length : 0
                  const isDeleting = deleteMutation.isPending && deleteCallId === call.id
                  
                  return (
                    <TableRow 
                      key={call.id} 
                      className="cursor-pointer hover:bg-muted/50"
                      onClick={() => handleCallClick(call)}
                    >
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-muted-foreground" />
                          <div>
                            <p className="text-sm">
                              {call.started_at ? new Date(call.started_at).toLocaleDateString() : "N/A"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {call.started_at ? new Date(call.started_at).toLocaleTimeString() : ""}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge 
                            variant="secondary" 
                            className={cn(
                              "capitalize text-xs",
                              call.agent.provider === "vapi" && "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
                              call.agent.provider === "retell" && "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
                            )}
                          >
                            {call.agent.provider}
                          </Badge>
                          <span className="text-sm truncate max-w-[120px]">{call.agent.name}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-sm">
                          <p>{call.caller_name || "Unknown"}</p>
                          {call.phone_number && (
                            <p className="text-xs text-muted-foreground font-mono">{call.phone_number}</p>
                          )}
                        </div>
                      </TableCell>
                      <TableCell className="text-center">
                        <span className="text-sm">{formatDuration(call.duration_seconds)}</span>
                      </TableCell>
                      <TableCell className="text-center">
                        {call.sentiment === "positive" ? (
                          <Tooltip>
                            <TooltipTrigger>
                              <Smile className="w-5 h-5 text-green-600 mx-auto" />
                            </TooltipTrigger>
                            <TooltipContent>Positive</TooltipContent>
                          </Tooltip>
                        ) : call.sentiment === "negative" ? (
                          <Tooltip>
                            <TooltipTrigger>
                              <Frown className="w-5 h-5 text-red-600 mx-auto" />
                            </TooltipTrigger>
                            <TooltipContent>Negative</TooltipContent>
                          </Tooltip>
                        ) : call.sentiment === "neutral" ? (
                          <Tooltip>
                            <TooltipTrigger>
                              <Meh className="w-5 h-5 text-amber-600 mx-auto" />
                            </TooltipTrigger>
                            <TooltipContent>Neutral</TooltipContent>
                          </Tooltip>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {call.call_successful === true ? (
                          <CheckCircle2 className="w-5 h-5 text-green-600 mx-auto" />
                        ) : call.call_successful === false ? (
                          <XCircle className="w-5 h-5 text-red-600 mx-auto" />
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        {hasStructuredData ? (
                          <Badge variant="secondary" className="bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400">
                            {fieldCount} fields
                          </Badge>
                        ) : call.has_analysis ? (
                          <Badge variant="outline" className="text-muted-foreground">
                            Analysis only
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-muted-foreground border-dashed">
                            No data
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-8 w-8 p-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <ChevronRight className="w-4 h-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>View details</TooltipContent>
                          </Tooltip>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button 
                                variant="ghost" 
                                size="sm" 
                                className="h-8 w-8 p-0 text-destructive hover:text-destructive hover:bg-destructive/10"
                                onClick={(e) => handleDeleteClick(e, call.id)}
                                disabled={isDeleting}
                              >
                                {isDeleting ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Trash2 className="w-4 h-4" />
                                )}
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Delete call</TooltipContent>
                          </Tooltip>
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-8 text-muted-foreground">
              <Database className="w-10 h-10 mx-auto mb-3 opacity-50" />
              <p className="font-medium">No calls yet</p>
              <p className="text-sm mt-1">
                Calls will appear here once your agents start receiving calls
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Call</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this call? This action cannot be undone.
              All extracted data and analysis for this call will be permanently removed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setDeleteCallId(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              <Trash2 className="w-4 h-4 mr-2" />
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
