"use client"

import { useState, useEffect } from "react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Building2,
  Loader2,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  Users,
  Calendar,
  CalendarCheck,
  UserPlus,
} from "lucide-react"
import type { FunctionTool, FunctionToolParameterProperty } from "@/types/database.types"
import { toast } from "sonner"
import { ALL_TIMEZONES, getTimezonesByRegion } from "@/lib/utils/timezones"
import { useWorkspaceSettings } from "@/lib/hooks/use-workspace-settings"

// ============================================================================
// TYPES
// ============================================================================

interface GhlToolConfigDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tool: FunctionTool | null
  onSave: (tool: FunctionTool) => void
  workspaceSlug: string
}

interface CustomParameter {
  name: string
  type: "string" | "number" | "boolean"
  description: string
  required: boolean
}

const GHL_TOOL_TYPES = {
  goHighLevelContactGet: {
    name: "Get Contact",
    icon: Users,
    description: "Search for a contact in GoHighLevel CRM by email or phone number.",
    requiresLocationId: true,
    requiresCalendarId: false,
    requiresTimezone: false,
    defaultDescription: "Search for a contact in GHL CRM by email or phone number. Returns contact details if found.",
  },
  goHighLevelContactCreate: {
    name: "Create Contact",
    icon: UserPlus,
    description: "Create a new contact in GoHighLevel CRM with name, email, and phone.",
    requiresLocationId: true,
    requiresCalendarId: false,
    requiresTimezone: false,
    defaultDescription: "Create a new contact in GHL CRM. Requires first name, and optionally last name, email, and phone.",
  },
  goHighLevelCalendarAvailability: {
    name: "Check Calendar Availability",
    icon: Calendar,
    description: "Check available time slots on a GoHighLevel calendar for booking.",
    requiresLocationId: false,
    requiresCalendarId: true,
    requiresTimezone: true,
    defaultDescription: "Check available appointment slots on the calendar. Provide a date range to see open times.",
  },
  goHighLevelCalendarEventCreate: {
    name: "Create Calendar Event",
    icon: CalendarCheck,
    description: "Book an appointment on a GoHighLevel calendar for a contact.",
    requiresLocationId: false,
    requiresCalendarId: true,
    requiresTimezone: false,
    defaultDescription: "Book an appointment on the calendar. Requires contact ID, title, start time, and end time.",
  },
} as const

type GhlToolType = keyof typeof GHL_TOOL_TYPES

// ============================================================================
// COMPONENT
// ============================================================================

export function GhlToolConfigDialog({
  open,
  onOpenChange,
  tool,
  onSave,
  workspaceSlug,
}: GhlToolConfigDialogProps) {
  const { data: workspace, isLoading: isLoadingWorkspace } = useWorkspaceSettings()
  const workspaceSettings = workspace?.settings as { timezone?: string } | undefined
  const workspaceTimezone = workspaceSettings?.timezone || "UTC"

  const [description, setDescription] = useState("")
  const [locationId, setLocationId] = useState("")
  const [calendarId, setCalendarId] = useState("")
  const [timezone, setTimezone] = useState("")
  const [customParameters, setCustomParameters] = useState<CustomParameter[]>([])
  const [hasGhlIntegration, setHasGhlIntegration] = useState(false)
  const [isLoadingIntegration, setIsLoadingIntegration] = useState(true)

  const [newParamName, setNewParamName] = useState("")
  const [newParamType, setNewParamType] = useState<CustomParameter["type"]>("string")
  const [newParamDescription, setNewParamDescription] = useState("")
  const [newParamRequired, setNewParamRequired] = useState(false)

  const toolType = tool?.tool_type as GhlToolType | undefined
  const toolConfig = toolType ? GHL_TOOL_TYPES[toolType] : null

  useEffect(() => {
    if (open) {
      checkGhlIntegration()
    }
  }, [open, workspaceSlug])

  useEffect(() => {
    if (!open || isLoadingWorkspace) return

    if (tool) {
      setDescription(tool.description || toolConfig?.defaultDescription || "")
      setLocationId(tool.ghl_location_id || "")
      setCalendarId(tool.ghl_calendar_id || "")
      setTimezone(tool.timezone || workspaceTimezone)
      
      const existingCustomParams: CustomParameter[] = []
      if (tool.parameters?.properties) {
        const builtInParams = getBuiltInParameters(tool.tool_type as GhlToolType)
        Object.entries(tool.parameters.properties).forEach(([name, prop]) => {
          if (!builtInParams.includes(name)) {
            existingCustomParams.push({
              name,
              type: (prop as FunctionToolParameterProperty).type as CustomParameter["type"] || "string",
              description: (prop as FunctionToolParameterProperty).description || "",
              required: tool.parameters?.required?.includes(name) || false,
            })
          }
        })
      }
      setCustomParameters(existingCustomParams)
    } else {
      setDescription(toolConfig?.defaultDescription || "")
      setLocationId("")
      setCalendarId("")
      setTimezone(workspaceTimezone)
      setCustomParameters([])
    }
  }, [open, tool, toolConfig, workspaceTimezone, isLoadingWorkspace])

  const checkGhlIntegration = async () => {
    setIsLoadingIntegration(true)
    try {
      const response = await fetch(`/api/w/${workspaceSlug}/integrations`)
      if (response.ok) {
        const result = await response.json()
        const integrations = result.data?.data || []
        const ghlIntegration = integrations.find(
          (i: { provider: string; is_active: boolean }) => i.provider === "ghl" && i.is_active
        )
        setHasGhlIntegration(!!ghlIntegration)
      }
    } catch (error) {
      console.error("Error checking GHL integration:", error)
    } finally {
      setIsLoadingIntegration(false)
    }
  }

  const getBuiltInParameters = (type: GhlToolType): string[] => {
    switch (type) {
      case "goHighLevelContactGet":
        return ["email", "phone"]
      case "goHighLevelContactCreate":
        return ["firstName", "lastName", "email", "phone"]
      case "goHighLevelCalendarAvailability":
        return ["startDate", "endDate"]
      case "goHighLevelCalendarEventCreate":
        return ["contactId", "title", "startTime", "endTime"]
      default:
        return []
    }
  }

  const buildParameters = (type: GhlToolType): FunctionTool["parameters"] => {
    const properties: Record<string, FunctionToolParameterProperty> = {}
    const required: string[] = []

    switch (type) {
      case "goHighLevelContactGet":
        properties.email = {
          type: "string",
          description: "Email address of the contact to search for",
        }
        properties.phone = {
          type: "string",
          description: "Phone number of the contact to search for",
        }
        break

      case "goHighLevelContactCreate":
        properties.firstName = {
          type: "string",
          description: "First name of the contact",
        }
        properties.lastName = {
          type: "string",
          description: "Last name of the contact",
        }
        properties.email = {
          type: "string",
          description: "Email address of the contact",
        }
        properties.phone = {
          type: "string",
          description: "Phone number of the contact",
        }
        required.push("firstName")
        break

      case "goHighLevelCalendarAvailability":
        properties.startDate = {
          type: "number",
          description: "Start date/time in epoch milliseconds",
        }
        properties.endDate = {
          type: "number",
          description: "End date/time in epoch milliseconds",
        }
        required.push("startDate", "endDate")
        break

      case "goHighLevelCalendarEventCreate":
        properties.contactId = {
          type: "string",
          description: "The GHL contact ID for the appointment",
        }
        properties.title = {
          type: "string",
          description: "Title or subject of the appointment",
        }
        properties.startTime = {
          type: "string",
          description: "Start time in ISO 8601 format (e.g., 2024-01-15T10:00:00-05:00)",
        }
        properties.endTime = {
          type: "string",
          description: "End time in ISO 8601 format (e.g., 2024-01-15T11:00:00-05:00)",
        }
        required.push("contactId", "title", "startTime", "endTime")
        break
    }

    customParameters.forEach((param) => {
      properties[param.name] = {
        type: param.type,
        description: param.description,
      }
      if (param.required) {
        required.push(param.name)
      }
    })

    return {
      type: "object",
      properties,
      required: required.length > 0 ? required : undefined,
    }
  }

  const handleAddParameter = () => {
    if (!newParamName.trim()) {
      toast.error("Parameter name is required")
      return
    }

    const sanitizedName = newParamName.trim().replace(/\s+/g, "_")

    if (customParameters.some((p) => p.name === sanitizedName)) {
      toast.error("A parameter with this name already exists")
      return
    }

    const builtInParams = toolType ? getBuiltInParameters(toolType) : []
    if (builtInParams.includes(sanitizedName)) {
      toast.error("This name conflicts with a built-in parameter")
      return
    }

    setCustomParameters([
      ...customParameters,
      {
        name: sanitizedName,
        type: newParamType,
        description: newParamDescription.trim(),
        required: newParamRequired,
      },
    ])

    setNewParamName("")
    setNewParamType("string")
    setNewParamDescription("")
    setNewParamRequired(false)
  }

  const handleRemoveParameter = (index: number) => {
    setCustomParameters(customParameters.filter((_, i) => i !== index))
  }

  const handleSave = () => {
    if (!tool || !toolType) return

    if (toolConfig?.requiresLocationId && !locationId.trim()) {
      toast.error("Location ID is required for this tool")
      return
    }

    if (toolConfig?.requiresCalendarId && !calendarId.trim()) {
      toast.error("Calendar ID is required for this tool")
      return
    }

    const updatedTool: FunctionTool = {
      ...tool,
      description: description.trim() || toolConfig?.defaultDescription || "",
      parameters: buildParameters(toolType),
      ghl_location_id: locationId.trim() || undefined,
      ghl_calendar_id: calendarId.trim() || undefined,
      timezone: toolConfig?.requiresTimezone ? timezone : undefined,
    }

    onSave(updatedTool)
    onOpenChange(false)
  }

  const handleClose = () => {
    onOpenChange(false)
  }

  const isValid = () => {
    if (!hasGhlIntegration) return false
    if (toolConfig?.requiresLocationId && !locationId.trim()) return false
    if (toolConfig?.requiresCalendarId && !calendarId.trim()) return false
    return true
  }

  const ToolIcon = toolConfig?.icon || Building2

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ToolIcon className="h-5 w-5 text-orange-600" />
            Configure {toolConfig?.name || "GHL Tool"}
          </DialogTitle>
          <DialogDescription>
            {toolConfig?.description || "Configure your GoHighLevel tool settings."}
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh] pr-4">
          <div className="space-y-6">
            {/* GHL Integration Check */}
            {isLoadingIntegration ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Checking GoHighLevel integration...
              </div>
            ) : !hasGhlIntegration ? (
              <div className="flex items-start gap-2 p-4 rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-800">
                <AlertCircle className="h-5 w-5 text-amber-600 dark:text-amber-400 mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <p className="text-sm font-medium text-amber-800 dark:text-amber-200">
                    GoHighLevel integration not configured
                  </p>
                  <p className="text-xs text-amber-700 dark:text-amber-300 mt-1">
                    Please add your GoHighLevel API key in <strong>Integrations</strong> (sidebar menu) before adding GHL tools to agents.
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-2 p-4 rounded-lg border border-green-200 bg-green-50 dark:bg-green-900/20 dark:border-green-800">
                <CheckCircle2 className="h-5 w-5 text-green-600 dark:text-green-400 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="text-sm font-medium text-green-800 dark:text-green-200">
                    GoHighLevel integration connected
                  </p>
                  <p className="text-xs text-green-700 dark:text-green-300 mt-1">
                    You can manage your GHL connection in <strong>Integrations</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Description */}
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                placeholder="Describe what this tool does..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                disabled={!hasGhlIntegration}
                rows={3}
              />
              <p className="text-xs text-muted-foreground">
                This description helps the AI understand when to use this tool.
              </p>
            </div>

            {/* Location ID (for contact tools) */}
            {toolConfig?.requiresLocationId && (
              <div className="space-y-2">
                <Label htmlFor="location_id">
                  Location ID <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="location_id"
                  placeholder="ve9EPM428h8vShlRW1KT"
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  disabled={!hasGhlIntegration}
                />
                <p className="text-xs text-muted-foreground">
                  Your GoHighLevel location ID. Find this in Settings → Business Info → Location ID.
                </p>
              </div>
            )}

            {/* Calendar ID (for calendar tools) */}
            {toolConfig?.requiresCalendarId && (
              <div className="space-y-2">
                <Label htmlFor="calendar_id">
                  Calendar ID <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="calendar_id"
                  placeholder="CVokAlI8fgw4WYWoCtQz"
                  value={calendarId}
                  onChange={(e) => setCalendarId(e.target.value)}
                  disabled={!hasGhlIntegration}
                />
                <p className="text-xs text-muted-foreground">
                  Your GoHighLevel calendar ID. Find this in Calendars → Select Calendar → Settings.
                </p>
              </div>
            )}

            {/* Timezone (for availability check) */}
            {toolConfig?.requiresTimezone && (
              <div className="space-y-2">
                <Label htmlFor="timezone">Timezone</Label>
                <Select
                  value={timezone || workspaceTimezone}
                  onValueChange={setTimezone}
                  disabled={!hasGhlIntegration || isLoadingWorkspace}
                >
                  <SelectTrigger id="timezone">
                    <SelectValue placeholder={isLoadingWorkspace ? "Loading..." : "Select timezone"} />
                  </SelectTrigger>
                  <SelectContent>
                    {getTimezonesByRegion().map((region) => (
                      <SelectGroup key={region.name}>
                        <SelectLabel>{region.name}</SelectLabel>
                        {region.timezones.map((tz) => (
                          <SelectItem key={tz.value} value={tz.value}>
                            {tz.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Timezone for availability slots.
                  {!isLoadingWorkspace && workspaceSettings?.timezone && (
                    <> Workspace default: <strong>{workspaceTimezone}</strong></>
                  )}
                </p>
              </div>
            )}

            <Separator />

            {/* Built-in Parameters Display */}
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-medium mb-1">Built-in Parameters</h3>
                <p className="text-xs text-muted-foreground">
                  These parameters are automatically included for this tool.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {toolType &&
                  getBuiltInParameters(toolType).map((param) => (
                    <Badge key={param} variant="secondary">
                      {param}
                    </Badge>
                  ))}
              </div>
            </div>

            <Separator />

            {/* Custom Parameters */}
            <div className="space-y-4">
              <div>
                <h3 className="text-sm font-medium mb-1">Custom Parameters (Optional)</h3>
                <p className="text-xs text-muted-foreground">
                  Add custom parameters to collect additional information.
                </p>
              </div>

              {/* Existing Parameters */}
              {customParameters.length > 0 && (
                <div className="space-y-2">
                  {customParameters.map((param, index) => (
                    <div
                      key={index}
                      className="flex items-center justify-between p-3 rounded-lg border bg-muted/50"
                    >
                      <div className="flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-sm">{param.name}</span>
                          <Badge variant="outline" className="text-xs">
                            {param.type}
                          </Badge>
                          {param.required && (
                            <Badge variant="secondary" className="text-xs">
                              Required
                            </Badge>
                          )}
                        </div>
                        {param.description && (
                          <p className="text-xs text-muted-foreground mt-1">
                            {param.description}
                          </p>
                        )}
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRemoveParameter(index)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {/* Add New Parameter Form */}
              <div className="space-y-3 p-4 rounded-lg border bg-background">
                <h4 className="text-sm font-medium">Add Custom Parameter</h4>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="param_name" className="text-xs">
                      Parameter Name
                    </Label>
                    <Input
                      id="param_name"
                      placeholder="custom_field"
                      value={newParamName}
                      onChange={(e) => setNewParamName(e.target.value)}
                      disabled={!hasGhlIntegration}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="param_type" className="text-xs">
                      Type
                    </Label>
                    <Select
                      value={newParamType}
                      onValueChange={(v) => setNewParamType(v as CustomParameter["type"])}
                      disabled={!hasGhlIntegration}
                    >
                      <SelectTrigger id="param_type">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="string">String</SelectItem>
                        <SelectItem value="number">Number</SelectItem>
                        <SelectItem value="boolean">Boolean</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="param_description" className="text-xs">
                    Description
                  </Label>
                  <Input
                    id="param_description"
                    placeholder="Description of this parameter"
                    value={newParamDescription}
                    onChange={(e) => setNewParamDescription(e.target.value)}
                    disabled={!hasGhlIntegration}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="param_required"
                    checked={newParamRequired}
                    onChange={(e) => setNewParamRequired(e.target.checked)}
                    disabled={!hasGhlIntegration}
                    className="rounded border-gray-300"
                  />
                  <Label htmlFor="param_required" className="text-xs font-normal">
                    Required parameter
                  </Label>
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddParameter}
                  disabled={!hasGhlIntegration}
                  className="w-full"
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Parameter
                </Button>
              </div>
            </div>
          </div>
        </ScrollArea>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!isValid()}>
            Save Tool
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
