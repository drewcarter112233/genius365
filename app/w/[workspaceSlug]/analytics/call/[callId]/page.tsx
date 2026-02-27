"use client"

import { useState } from "react"
import { useParams, useRouter } from "next/navigation"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import {
  ArrowLeft,
  Phone,
  Clock,
  User,
  Calendar,
  CheckCircle2,
  XCircle,
  Database,
  AlertCircle,
  Trash2,
  Loader2,
  Smile,
  Meh,
  Frown,
} from "lucide-react"
import { cn } from "@/lib/utils"
import Link from "next/link"
import { toast } from "sonner"

interface CallDetails {
  id: string
  external_id: string | null
  status: string
  duration_seconds: number | null
  total_cost: number | null
  sentiment: string | null
  started_at: string | null
  ended_at: string | null
  summary: string | null
  caller_name: string | null
  phone_number: string | null
  structured_data: Record<string, unknown> | null
  analysis_data: Record<string, unknown> | null
  call_successful: boolean | null
  agent: {
    id: string
    name: string
    provider: string
    description: string | null
  }
}

function formatDuration(seconds: number | null): string {
  if (!seconds) return "0s"
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  if (mins === 0) return `${secs}s`
  if (mins < 60) return `${mins}m ${secs}s`
  const hours = Math.floor(mins / 60)
  const remainingMins = mins % 60
  return `${hours}h ${remainingMins}m`
}

function formatDate(dateString: string | null): string {
  if (!dateString) return "N/A"
  return new Date(dateString).toLocaleString()
}

function LoadingSkeleton() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Skeleton className="h-10 w-10" />
        <Skeleton className="h-8 w-48" />
      </div>
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
    </div>
  )
}

function EmptyState({ title, description, icon: Icon }: { title: string; description: string; icon: React.ElementType }) {
  return (
    <div className="text-center py-12 text-muted-foreground border rounded-lg bg-muted/20">
      <Icon className="w-12 h-12 mx-auto mb-4 opacity-50" />
      <p className="font-medium text-lg">{title}</p>
      <p className="text-sm mt-2 max-w-md mx-auto">{description}</p>
    </div>
  )
}

export default function CallDetailPage() {
  const params = useParams()
  const router = useRouter()
  const queryClient = useQueryClient()
  const workspaceSlug = params.workspaceSlug as string
  const callId = params.callId as string
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)

  const { data: call, isLoading, error } = useQuery({
    queryKey: ["call-details", workspaceSlug, callId],
    queryFn: async () => {
      const response = await fetch(`/api/w/${workspaceSlug}/calls/${callId}`)
      if (!response.ok) {
        if (response.status === 404) {
          throw new Error("Call not found")
        }
        throw new Error("Failed to fetch call details")
      }
      const result = await response.json()
      return result.data as CallDetails
    },
    enabled: !!workspaceSlug && !!callId,
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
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
      router.push(`/w/${workspaceSlug}/analytics`)
    },
    onError: () => {
      toast.error("Failed to delete call")
    },
  })

  const handleDelete = () => {
    deleteMutation.mutate()
    setIsDeleteDialogOpen(false)
  }

  if (isLoading) {
    return (
      <div className="container max-w-3xl mx-auto py-6 px-4">
        <LoadingSkeleton />
      </div>
    )
  }

  if (error || !call) {
    return (
      <div className="container max-w-3xl mx-auto py-6 px-4">
        <div className="text-center py-16">
          <AlertCircle className="w-16 h-16 mx-auto text-muted-foreground mb-4" />
          <h2 className="text-2xl font-bold mb-2">Call Not Found</h2>
          <p className="text-muted-foreground mb-6">
            The call you're looking for doesn't exist or you don't have access to it.
          </p>
          <Button asChild>
            <Link href={`/w/${workspaceSlug}/analytics`}>
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back to Analytics
            </Link>
          </Button>
        </div>
      </div>
    )
  }

  const structuredData = call.structured_data || {}
  const hasStructuredData = Object.keys(structuredData).length > 0

  return (
    <div className="container max-w-3xl mx-auto py-6 px-4">
      {/* Header */}
      <div className="flex items-center gap-4 mb-6">
        <Button variant="ghost" size="icon" asChild>
          <Link href={`/w/${workspaceSlug}/analytics`}>
            <ArrowLeft className="w-5 h-5" />
          </Link>
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold flex items-center gap-3">
            <Database className="w-6 h-6" />
            Extracted Fields
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            Post-call analysis data
          </p>
        </div>
        <Badge 
          variant="secondary" 
          className={cn(
            "capitalize text-sm px-3 py-1",
            call.agent.provider === "vapi" && "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400",
            call.agent.provider === "retell" && "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-400",
          )}
        >
          {call.agent.provider}
        </Badge>
        <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" size="icon" className="text-destructive hover:text-destructive hover:bg-destructive/10">
              <Trash2 className="w-4 h-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Call</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this call? This action cannot be undone.
                All extracted data and analysis for this call will be permanently removed.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4 mr-2" />
                    Delete
                  </>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>

      <div className="space-y-6">
        {/* Call Summary Card */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                <span>{formatDate(call.started_at)}</span>
              </div>
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-muted-foreground" />
                <span>{formatDuration(call.duration_seconds)}</span>
              </div>
              <div className="flex items-center gap-2">
                <User className="w-4 h-4 text-muted-foreground" />
                <span>{call.caller_name || "Unknown"}</span>
              </div>
              {call.phone_number && (
                <div className="flex items-center gap-2">
                  <Phone className="w-4 h-4 text-muted-foreground" />
                  <span className="font-mono">{call.phone_number}</span>
                </div>
              )}
              <div className="flex items-center gap-2">
                {call.call_successful === true ? (
                  <Badge className="bg-green-600">
                    <CheckCircle2 className="w-3 h-3 mr-1" />
                    Goal Achieved
                  </Badge>
                ) : call.call_successful === false ? (
                  <Badge variant="destructive">
                    <XCircle className="w-3 h-3 mr-1" />
                    Goal Not Achieved
                  </Badge>
                ) : (
                  <Badge variant="outline">Goal: N/A</Badge>
                )}
              </div>
              {/* Sentiment Badge */}
              <div className="flex items-center gap-2">
                {call.sentiment === "positive" ? (
                  <Badge className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
                    <Smile className="w-3 h-3 mr-1" />
                    Positive
                  </Badge>
                ) : call.sentiment === "negative" ? (
                  <Badge className="bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                    <Frown className="w-3 h-3 mr-1" />
                    Negative
                  </Badge>
                ) : call.sentiment === "neutral" ? (
                  <Badge className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                    <Meh className="w-3 h-3 mr-1" />
                    Neutral
                  </Badge>
                ) : (
                  <Badge variant="outline">Sentiment: N/A</Badge>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Extracted Fields */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Database className="w-4 h-4" />
              Extracted Fields
              {hasStructuredData && (
                <Badge variant="secondary" className="ml-2">
                  {Object.keys(structuredData).length} fields
                </Badge>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {hasStructuredData ? (
              <div className="divide-y">
                {Object.entries(structuredData).map(([key, value]) => (
                  <div 
                    key={key} 
                    className="flex items-start justify-between py-4 first:pt-0 last:pb-0"
                  >
                    <span className="font-mono text-sm text-muted-foreground bg-muted px-2 py-1 rounded">
                      {key}
                    </span>
                    <span className="font-medium text-sm text-right max-w-[60%] break-words ml-4">
                      {value === null || value === undefined 
                        ? <span className="text-muted-foreground italic">null</span>
                        : typeof value === "object" 
                          ? <pre className="text-xs bg-muted p-2 rounded overflow-auto max-h-32">{JSON.stringify(value, null, 2)}</pre>
                          : typeof value === "boolean"
                            ? <Badge variant={value ? "default" : "secondary"}>{String(value)}</Badge>
                            : String(value)
                      }
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Database}
                title="No extracted fields"
                description="Post-call analysis did not extract any custom fields from this call. Ensure your agent has structured outputs configured."
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
