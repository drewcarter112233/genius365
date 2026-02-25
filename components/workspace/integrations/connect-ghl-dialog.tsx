"use client"

import { useState, useEffect } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Separator } from "@/components/ui/separator"
import { Loader2, Eye, EyeOff, ExternalLink, Trash2, Building2 } from "lucide-react"
import {
  useCreateWorkspaceIntegration,
  useUpdateWorkspaceIntegration,
  useDeleteWorkspaceIntegration,
  useWorkspaceIntegration,
} from "@/lib/hooks/use-workspace-integrations"
import { toast } from "sonner"

// ============================================================================
// FORM SCHEMA
// ============================================================================

const ghlFormSchema = z.object({
  name: z.string().min(1, "Connection name is required").max(255),
  ghl_api_key: z.string().min(1, "GoHighLevel API Key is required"),
})

type GhlFormData = z.infer<typeof ghlFormSchema>

// ============================================================================
// COMPONENT
// ============================================================================

interface ConnectGhlDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  isManageMode?: boolean
}

function maskApiKey(hasKey: boolean): string {
  return hasKey ? "••••••••••••••••" : "Not configured"
}

export function ConnectGhlDialog({
  open,
  onOpenChange,
  isManageMode = false,
}: ConnectGhlDialogProps) {
  const [showApiKey, setShowApiKey] = useState(false)
  const [showDisconnectConfirm, setShowDisconnectConfirm] = useState(false)

  const createIntegration = useCreateWorkspaceIntegration()
  const updateIntegration = useUpdateWorkspaceIntegration("ghl")
  const deleteIntegration = useDeleteWorkspaceIntegration()

  const {
    data: integrationDetails,
    isLoading: isLoadingDetails,
  } = useWorkspaceIntegration(isManageMode ? "ghl" : "")

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<GhlFormData>({
    resolver: zodResolver(ghlFormSchema),
    defaultValues: {
      name: "",
      ghl_api_key: "",
    },
  })

  useEffect(() => {
    if (open && isManageMode && integrationDetails) {
      reset({
        name: integrationDetails.name,
        ghl_api_key: "",
      })
    } else if (open && !isManageMode) {
      reset({
        name: "GoHighLevel",
        ghl_api_key: "",
      })
    }
  }, [open, isManageMode, integrationDetails, reset])

  const onSubmit = async (data: GhlFormData) => {
    console.log("[GHL Dialog] Submitting form:", { 
      isManageMode, 
      name: data.name, 
      hasApiKey: !!data.ghl_api_key,
      apiKeyLength: data.ghl_api_key?.length 
    })
    
    try {
      if (isManageMode) {
        console.log("[GHL Dialog] Updating existing integration")
        await updateIntegration.mutateAsync({
          name: data.name,
          default_secret_key: data.ghl_api_key,
        })
        console.log("[GHL Dialog] Update successful")
        toast.success("GoHighLevel integration updated successfully!")
      } else {
        console.log("[GHL Dialog] Creating new integration")
        const result = await createIntegration.mutateAsync({
          provider: "ghl",
          name: data.name,
          default_secret_key: data.ghl_api_key,
          additional_keys: [],
        })
        console.log("[GHL Dialog] Create successful:", result)
        toast.success("GoHighLevel integration connected successfully!")
      }
      onOpenChange(false)
    } catch (error: any) {
      console.error("[GHL Dialog] Error saving GoHighLevel integration:", error)
      console.error("[GHL Dialog] Error details:", error?.message || error)
      toast.error(isManageMode ? "Failed to update integration" : "Failed to connect integration")
    }
  }

  const handleDisconnect = async () => {
    if (!integrationDetails) return

    try {
      await deleteIntegration.mutateAsync("ghl")
      toast.success("GoHighLevel integration disconnected")
      setShowDisconnectConfirm(false)
      onOpenChange(false)
    } catch (error) {
      console.error("Error disconnecting GoHighLevel:", error)
      toast.error("Failed to disconnect integration")
    }
  }

  const handleClose = () => {
    if (!createIntegration.isPending && !updateIntegration.isPending) {
      onOpenChange(false)
    }
  }

  const isPending = createIntegration.isPending || updateIntegration.isPending

  return (
    <>
      <Dialog open={open} onOpenChange={handleClose}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-3">
              <Building2 className="h-6 w-6 text-orange-600" />
              {isManageMode ? "Manage GoHighLevel" : "Connect GoHighLevel"}
            </DialogTitle>
            <DialogDescription>
              {isManageMode
                ? "Update your GoHighLevel API credentials."
                : "Enter your GoHighLevel API key to enable CRM and calendar tools."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
            {/* Connection Name */}
            <div className="space-y-2">
              <Label htmlFor="name">Connection Name</Label>
              <Input
                id="name"
                placeholder="GoHighLevel"
                {...register("name")}
                disabled={isPending}
              />
              {errors.name && (
                <p className="text-sm text-destructive">{errors.name.message}</p>
              )}
            </div>

            <Separator />

            {/* API Key */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="ghl_api_key">GoHighLevel API Key</Label>
                <a
                  href="https://help.gohighlevel.com/support/solutions/articles/155000002294-how-to-generate-location-api-key"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1"
                >
                  Get API Key
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
              <div className="relative">
                <Input
                  id="ghl_api_key"
                  type={showApiKey ? "text" : "password"}
                  placeholder={isManageMode ? maskApiKey(true) : "pit-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"}
                  {...register("ghl_api_key")}
                  disabled={isPending}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showApiKey ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              {errors.ghl_api_key && (
                <p className="text-sm text-destructive">{errors.ghl_api_key.message}</p>
              )}
              <p className="text-xs text-muted-foreground">
                Use a Location API Key (not Agency API Key) for workspace-level access.
              </p>
            </div>

            <Separator />

            {/* Documentation Link */}
            <div className="rounded-lg border bg-muted/50 p-4 space-y-2">
              <p className="text-sm font-medium">What you can do with GoHighLevel</p>
              <ul className="text-xs text-muted-foreground space-y-1 list-disc list-inside">
                <li>Search and create contacts in your CRM</li>
                <li>Check calendar availability for appointments</li>
                <li>Book appointments directly from voice calls</li>
              </ul>
              <a
                href="https://highlevel.stoplight.io/docs/integrations"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-primary hover:underline inline-flex items-center gap-1"
              >
                View API Documentation
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <DialogFooter className="gap-2">
              {isManageMode && (
                <Button
                  type="button"
                  variant="destructive"
                  onClick={() => setShowDisconnectConfirm(true)}
                  disabled={isPending}
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Disconnect
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={handleClose}
                disabled={isPending}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {isManageMode ? "Update" : "Connect"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Disconnect Confirmation Dialog */}
      <AlertDialog open={showDisconnectConfirm} onOpenChange={setShowDisconnectConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect GoHighLevel?</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the GoHighLevel integration from your workspace. Agents using GHL tools
              will no longer be able to access your contacts or calendars.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDisconnect}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteIntegration.isPending && (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              )}
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
