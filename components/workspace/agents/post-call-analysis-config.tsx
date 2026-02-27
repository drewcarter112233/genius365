"use client"

import { useState, useEffect, useMemo } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  BarChart3,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  Info,
  ChevronDown,
  ChevronRight,
  Sparkles,
  FileJson,
  AlertCircle,
  Heart,
  Check,
  Hash,
  ToggleLeft,
  Type,
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import type { PostCallAnalysisVariable, PostCallAnalysisConfig } from "@/types/api.types"

const VARIABLE_TYPES = [
  { value: "string", label: "Text", description: "Any text value" },
  { value: "number", label: "Number", description: "Numeric value" },
  { value: "boolean", label: "Yes/No", description: "True or false" },
  { value: "email", label: "Email", description: "Email address" },
  { value: "phone", label: "Phone", description: "Phone number" },
] as const

// Predefined sentiment analysis variables
const SENTIMENT_VARIABLES: PostCallAnalysisVariable[] = [
  { name: "overall_sentiment", type: "string", description: "Overall sentiment of the conversation (positive, negative, or neutral)", required: true },
  { name: "customer_satisfaction", type: "number", description: "Customer satisfaction score from 1-10 based on the conversation tone and outcome", required: true },
  { name: "emotional_tone", type: "string", description: "Primary emotional tone detected (e.g., frustrated, happy, confused, satisfied, neutral)", required: false },
  { name: "issue_resolved", type: "boolean", description: "Whether the customer's issue or query was successfully resolved", required: false },
  { name: "escalation_needed", type: "boolean", description: "Whether the call needs to be escalated to a human agent", required: false },
]

// Names of sentiment variables for easy checking
const SENTIMENT_VARIABLE_NAMES = SENTIMENT_VARIABLES.map(v => v.name)

// Icon mapping for variable types
const TYPE_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  string: Type,
  number: Hash,
  boolean: ToggleLeft,
}

function getTypeIcon(type: string): React.ComponentType<{ className?: string }> {
  return TYPE_ICONS[type] || Type
}

// ============================================================================
// SENTIMENT VARIABLE ITEM COMPONENT
// ============================================================================

interface SentimentVariableItemProps {
  variable: PostCallAnalysisVariable
  isSelected: boolean
  onToggle: () => void
  disabled?: boolean
}

function SentimentVariableItem({ variable, isSelected, onToggle, disabled }: SentimentVariableItemProps) {
  const Icon = getTypeIcon(variable.type)

  return (
    <div
      className={cn(
        "flex items-center gap-3 p-3 rounded-lg border transition-all",
        disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        isSelected
          ? "border-primary bg-primary/5"
          : "hover:bg-muted/50 hover:border-muted-foreground/20"
      )}
      onClick={() => !disabled && onToggle()}
    >
      <div
        className={cn(
          "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
          isSelected ? "bg-primary text-primary-foreground" : "bg-muted"
        )}
      >
        <Icon className="h-4 w-4" />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm font-mono">{variable.name}</span>
          <Badge variant="outline" className="text-xs">
            {variable.type}
          </Badge>
          {variable.required && (
            <Badge variant="secondary" className="text-xs">
              Required
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5">
          {variable.description}
        </p>
      </div>
      <div
        className={cn(
          "h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
          isSelected ? "border-primary bg-primary" : "border-muted-foreground/30"
        )}
      >
        {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
      </div>
    </div>
  )
}

// ============================================================================
// SENTIMENT ANALYSIS CONFIG COMPONENT (SEPARATE CARD)
// ============================================================================

interface SentimentAnalysisConfigProps {
  config: PostCallAnalysisConfig
  onChange: (config: PostCallAnalysisConfig) => void
  disabled?: boolean
  compact?: boolean
}

export function SentimentAnalysisConfig({
  config,
  onChange,
  disabled = false,
  compact = false,
}: SentimentAnalysisConfigProps) {
  // Track if sentiment panel is expanded (toggle is on)
  const [isSentimentPanelOpen, setIsSentimentPanelOpen] = useState(false)

  // Get currently selected sentiment variables
  const selectedSentimentVars = useMemo(() => 
    config.variables.filter(v => SENTIMENT_VARIABLE_NAMES.includes(v.name)),
    [config.variables]
  )
  
  // Get custom (non-sentiment) variables to preserve them
  const customVariables = useMemo(() => 
    config.variables.filter(v => !SENTIMENT_VARIABLE_NAMES.includes(v.name)),
    [config.variables]
  )

  // Panel is open if toggle is on OR if there are already selected sentiment vars
  const showSentimentPanel = isSentimentPanelOpen || selectedSentimentVars.length > 0

  // Check if a specific sentiment variable is selected
  const isVariableSelected = (varName: string) => 
    selectedSentimentVars.some(v => v.name === varName)

  // Toggle sentiment panel open/closed
  const handleToggleSentiment = (enabled: boolean) => {
    setIsSentimentPanelOpen(enabled)
    if (!enabled) {
      // Remove all sentiment variables but keep custom ones
      const shouldDisable = customVariables.length === 0
      onChange({ 
        ...config, 
        enabled: shouldDisable ? false : config.enabled,
        variables: customVariables 
      })
      if (selectedSentimentVars.length > 0) {
        toast.success("Sentiment analysis disabled")
      }
    }
  }

  // Toggle individual sentiment variable
  const handleToggleVariable = (variable: PostCallAnalysisVariable) => {
    const isCurrentlySelected = isVariableSelected(variable.name)
    
    if (isCurrentlySelected) {
      // Remove this variable
      const updatedVars = config.variables.filter(v => v.name !== variable.name)
      onChange({ 
        ...config, 
        enabled: updatedVars.length > 0 ? true : config.enabled,
        variables: updatedVars 
      })
    } else {
      // Add this variable
      onChange({ 
        ...config, 
        enabled: true,
        variables: [...config.variables, variable] 
      })
    }
  }

  // Add all sentiment variables
  const handleAddAll = () => {
    const newVars = SENTIMENT_VARIABLES.filter(
      sv => !config.variables.some(v => v.name === sv.name)
    )
    if (newVars.length > 0) {
      onChange({ 
        ...config, 
        enabled: true,
        variables: [...config.variables, ...newVars] 
      })
      toast.success(`Added ${newVars.length} sentiment variables`)
    } else {
      toast.info("All sentiment variables already selected")
    }
  }

  const allSelected = SENTIMENT_VARIABLES.every(sv => isVariableSelected(sv.name))
  const noneSelected = selectedSentimentVars.length === 0

  if (compact) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-pink-100 dark:bg-pink-950/50">
                <Heart className="h-4 w-4 text-pink-500" />
              </div>
              <div>
                <CardTitle className="text-sm">Sentiment Analysis</CardTitle>
                <CardDescription className="text-xs">
                  Analyze customer sentiment after each call
                </CardDescription>
              </div>
            </div>
            <Switch
              checked={showSentimentPanel}
              onCheckedChange={handleToggleSentiment}
              disabled={disabled}
            />
          </div>
        </CardHeader>

        {showSentimentPanel && (
          <CardContent className="pt-0">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs text-muted-foreground">
                  {noneSelected ? "Select variables to extract:" : `${selectedSentimentVars.length} of ${SENTIMENT_VARIABLES.length} selected`}
                </p>
                {!allSelected && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-6 text-xs"
                    onClick={handleAddAll}
                    disabled={disabled}
                  >
                    <Plus className="h-3 w-3 mr-1" />
                    Add All
                  </Button>
                )}
              </div>
              <div className="space-y-2">
                {SENTIMENT_VARIABLES.map((variable) => (
                  <SentimentVariableItem
                    key={variable.name}
                    variable={variable}
                    isSelected={isVariableSelected(variable.name)}
                    onToggle={() => handleToggleVariable(variable)}
                    disabled={disabled}
                  />
                ))}
              </div>
            </div>
          </CardContent>
        )}
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-pink-100 dark:bg-pink-950/50">
              <Heart className="h-5 w-5 text-pink-500" />
            </div>
            <div>
              <CardTitle className="text-base">Sentiment Analysis</CardTitle>
              <CardDescription>
                Automatically analyze customer sentiment and satisfaction after each call
              </CardDescription>
            </div>
          </div>
          <Switch
            checked={showSentimentPanel}
            onCheckedChange={handleToggleSentiment}
            disabled={disabled}
          />
        </div>
      </CardHeader>

      {showSentimentPanel && (
        <CardContent className="pt-0">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                {noneSelected ? "Select the variables you want to extract from each call:" : `${selectedSentimentVars.length} of ${SENTIMENT_VARIABLES.length} selected`}
              </p>
              {!allSelected && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleAddAll}
                  disabled={disabled}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add All
                </Button>
              )}
            </div>
            <div className="space-y-2">
              {SENTIMENT_VARIABLES.map((variable) => (
                <SentimentVariableItem
                  key={variable.name}
                  variable={variable}
                  isSelected={isVariableSelected(variable.name)}
                  onToggle={() => handleToggleVariable(variable)}
                  disabled={disabled}
                />
              ))}
            </div>
          </div>
        </CardContent>
      )}
    </Card>
  )
}

// ============================================================================
// HELPER COMPONENTS
// ============================================================================

interface VariableFormData {
  name: string
  type: PostCallAnalysisVariable["type"]
  description: string
  required: boolean
}

const DEFAULT_FORM_DATA: VariableFormData = {
  name: "",
  type: "string",
  description: "",
  required: false,
}

interface PostCallAnalysisConfigProps {
  config: PostCallAnalysisConfig
  onChange: (config: PostCallAnalysisConfig) => void
  provider: "vapi" | "retell" | "inspra"
  isLoading?: boolean
  disabled?: boolean
  compact?: boolean
}

interface VariableCardProps {
  variable: PostCallAnalysisVariable
  onEdit: () => void
  onDelete: () => void
  disabled?: boolean
  compact?: boolean
}

function VariableCard({ variable, onEdit, onDelete, disabled, compact }: VariableCardProps) {
  const typeInfo = VARIABLE_TYPES.find((t) => t.value === variable.type)
  
  return (
    <div className={cn(
      "flex items-start justify-between rounded-lg border bg-card hover:border-primary/50 transition-colors",
      compact ? "p-3" : "p-4"
    )}>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <code className={cn(
            "font-mono font-semibold text-primary",
            compact ? "text-xs" : "text-sm"
          )}>
            {variable.name}
          </code>
          <Badge variant="outline" className="text-xs">
            {typeInfo?.label || variable.type}
          </Badge>
          {variable.required && (
            <Badge variant="secondary" className="text-xs">
              Required
            </Badge>
          )}
        </div>
        <p className={cn(
          "text-muted-foreground line-clamp-2",
          compact ? "text-xs" : "text-sm"
        )}>
          {variable.description || "No description"}
        </p>
      </div>
      
      <div className="flex items-center gap-1 ml-3">
        <Button
          variant="ghost"
          size="icon"
          className={cn(compact ? "h-7 w-7" : "h-8 w-8")}
          onClick={onEdit}
          disabled={disabled}
        >
          <Pencil className={cn(compact ? "h-3.5 w-3.5" : "h-4 w-4")} />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className={cn(
            "text-destructive hover:text-destructive",
            compact ? "h-7 w-7" : "h-8 w-8"
          )}
          onClick={onDelete}
          disabled={disabled}
        >
          <Trash2 className={cn(compact ? "h-3.5 w-3.5" : "h-4 w-4")} />
        </Button>
      </div>
    </div>
  )
}

interface VariableDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  variable?: PostCallAnalysisVariable | null
  onSave: (data: VariableFormData) => void
  isSaving: boolean
  existingNames: string[]
}

function VariableDialog({ 
  open, 
  onOpenChange, 
  variable, 
  onSave, 
  isSaving,
  existingNames,
}: VariableDialogProps) {
  const [formData, setFormData] = useState<VariableFormData>(DEFAULT_FORM_DATA)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      if (variable) {
        setFormData({
          name: variable.name,
          type: variable.type,
          description: variable.description || "",
          required: variable.required,
        })
      } else {
        setFormData(DEFAULT_FORM_DATA)
      }
      setError(null)
    }
  }, [open, variable])

  const handleSubmit = () => {
    if (!formData.name.trim()) {
      setError("Variable name is required")
      return
    }
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(formData.name)) {
      setError("Name must start with a letter or underscore and contain only alphanumeric characters")
      return
    }
    const isDuplicate = existingNames.some(
      (name) => name.toLowerCase() === formData.name.toLowerCase() && 
                (!variable || variable.name.toLowerCase() !== formData.name.toLowerCase())
    )
    if (isDuplicate) {
      setError(`A variable named "${formData.name}" already exists`)
      return
    }
    setError(null)
    onSave(formData)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            {variable ? "Edit Analysis Variable" : "Add Analysis Variable"}
          </DialogTitle>
          <DialogDescription>
            {variable
              ? "Update the variable details below."
              : "Define a data field to extract from each call. The AI will analyze conversations and populate this field."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label htmlFor="var-name">
              Variable Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="var-name"
              value={formData.name}
              onChange={(e) => {
                const value = e.target.value.replace(/[^a-zA-Z0-9_]/g, "_")
                setFormData({ ...formData, name: value })
              }}
              placeholder="e.g., customer_name, appointment_date"
              className="font-mono"
              disabled={isSaving}
            />
            <p className="text-xs text-muted-foreground">
              Use snake_case naming (e.g., customer_email, callback_number)
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="var-type">Data Type</Label>
            <Select
              value={formData.type}
              onValueChange={(value) => setFormData({ ...formData, type: value as PostCallAnalysisVariable["type"] })}
              disabled={isSaving}
            >
              <SelectTrigger id="var-type">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {VARIABLE_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    <div className="flex flex-col">
                      <span>{type.label}</span>
                      <span className="text-xs text-muted-foreground">{type.description}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="var-description">Description / Extraction Prompt</Label>
            <Textarea
              id="var-description"
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe what this variable captures. E.g., 'The customer's full name as stated during the call'"
              rows={3}
              disabled={isSaving}
            />
            <p className="text-xs text-muted-foreground">
              A clear description helps the AI extract accurate information
            </p>
          </div>

          <div className="flex items-center justify-between rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="var-required" className="cursor-pointer">Required</Label>
              <p className="text-xs text-muted-foreground">
                Mark as required if this field must always be extracted
              </p>
            </div>
            <Switch
              id="var-required"
              checked={formData.required}
              onCheckedChange={(checked) => setFormData({ ...formData, required: checked })}
              disabled={isSaving}
            />
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="h-4 w-4" />
              {error}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSaving}>
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {variable ? "Save Changes" : "Add Variable"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function JsonSchemaPreview({ variables }: { variables: PostCallAnalysisVariable[] }) {
  const [isOpen, setIsOpen] = useState(false)
  
  const schema = {
    type: "object",
    properties: Object.fromEntries(
      variables.map((v) => [
        v.name,
        {
          type: v.type === "boolean" ? "boolean" : v.type === "number" ? "number" : "string",
          description: v.description || `The ${v.name} extracted from the call`,
          ...(v.type === "email" ? { format: "email" } : {}),
          ...(v.type === "phone" ? { pattern: "^[+]?[0-9\\s-()]+$" } : {}),
        },
      ])
    ),
    required: variables.filter((v) => v.required).map((v) => v.name),
  }

  if (variables.length === 0) return null

  return (
    <Collapsible open={isOpen} onOpenChange={setIsOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="w-full justify-between">
          <span className="flex items-center gap-2">
            <FileJson className="h-4 w-4" />
            Preview JSON Schema
          </span>
          {isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-2 p-3 bg-muted rounded-lg text-xs overflow-x-auto">
          {JSON.stringify(schema, null, 2)}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  )
}

// ============================================================================
// POST-CALL ANALYSIS CONFIG (STRUCTURED OUTPUT / CUSTOM VARIABLES)
// ============================================================================

export function PostCallAnalysisConfig({
  config,
  onChange,
  provider,
  isLoading = false,
  disabled = false,
  compact = false,
}: PostCallAnalysisConfigProps) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingVariable, setEditingVariable] = useState<PostCallAnalysisVariable | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [variableToDelete, setVariableToDelete] = useState<PostCallAnalysisVariable | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  // Only show custom variables (non-sentiment) in this component
  const customVariables = useMemo(() => 
    config.variables.filter(v => !SENTIMENT_VARIABLE_NAMES.includes(v.name)),
    [config.variables]
  )

  const existingNames = config.variables.map((v) => v.name)

  const handleToggleEnabled = (enabled: boolean) => {
    onChange({ ...config, enabled })
  }

  const handleOpenAdd = () => {
    setEditingVariable(null)
    setDialogOpen(true)
  }

  const handleOpenEdit = (variable: PostCallAnalysisVariable) => {
    setEditingVariable(variable)
    setDialogOpen(true)
  }

  const handleOpenDelete = (variable: PostCallAnalysisVariable) => {
    setVariableToDelete(variable)
    setDeleteConfirmOpen(true)
  }

  const handleSave = async (data: VariableFormData) => {
    setIsSaving(true)
    try {
      if (editingVariable) {
        const updatedVariables = config.variables.map((v) =>
          v.name === editingVariable.name
            ? { name: data.name, type: data.type, description: data.description, required: data.required }
            : v
        )
        onChange({ ...config, variables: updatedVariables })
        toast.success("Variable updated")
      } else {
        const newVariable: PostCallAnalysisVariable = {
          name: data.name,
          type: data.type,
          description: data.description,
          required: data.required,
        }
        onChange({ ...config, variables: [...config.variables, newVariable] })
        toast.success("Variable added")
      }
      setDialogOpen(false)
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Failed to save variable"
      toast.error(message)
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = () => {
    if (!variableToDelete) return
    const updatedVariables = config.variables.filter((v) => v.name !== variableToDelete.name)
    onChange({ ...config, variables: updatedVariables })
    toast.success("Variable deleted")
    setDeleteConfirmOpen(false)
    setVariableToDelete(null)
  }

  const providerHint = provider === "vapi" 
    ? "VAPI will create a Structured Output and extract these fields after each call."
    : provider === "retell"
    ? "Retell will analyze each call and extract these fields using post-call analysis."
    : "These fields will be extracted from each call using AI analysis."

  if (compact) {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm font-medium">Structured Output</span>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={handleToggleEnabled}
            disabled={disabled}
          />
        </div>

        {config.enabled && (
          <>
            <div className="flex items-start gap-2 p-2.5 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-800">
              <Info className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
              <div className="text-xs text-blue-700 dark:text-blue-300">
                <p>{providerHint}</p>
              </div>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-4">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-muted-foreground">Custom Variables</span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7"
                    onClick={handleOpenAdd}
                    disabled={disabled}
                  >
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    Add Variable
                  </Button>
                </div>
                {customVariables.length > 0 ? (
                  <div className="space-y-2">
                    {customVariables.map((variable) => (
                      <VariableCard
                        key={variable.name}
                        variable={variable}
                        onEdit={() => handleOpenEdit(variable)}
                        onDelete={() => handleOpenDelete(variable)}
                        disabled={disabled}
                        compact
                      />
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground text-center py-3 border rounded-lg bg-muted/30">
                    No custom variables defined yet.
                  </p>
                )}
              </div>
            )}

            <JsonSchemaPreview variables={customVariables} />
          </>
        )}

        <VariableDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          variable={editingVariable}
          onSave={handleSave}
          isSaving={isSaving}
          existingNames={existingNames}
        />

        <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Variable?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove the variable{" "}
                <code className="font-mono bg-muted px-1 rounded">
                  {variableToDelete?.name}
                </code>
                {" "}from structured output.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    )
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5" />
              Structured Output
            </CardTitle>
            <CardDescription className="mt-1.5">
              Define custom data fields to extract from each call automatically.
            </CardDescription>
          </div>
          <Switch
            checked={config.enabled}
            onCheckedChange={handleToggleEnabled}
            disabled={disabled}
          />
        </div>
      </CardHeader>
      
      {config.enabled && (
        <CardContent className="space-y-4">
          <div className="flex items-start gap-3 p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-800">
            <Info className="h-5 w-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div className="text-sm text-blue-700 dark:text-blue-300">
              <p className="font-medium mb-1">How it works</p>
              <p>{providerHint}</p>
            </div>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-medium">Custom Variables</h3>
                  <p className="text-xs text-muted-foreground">
                    Define fields to extract from calls
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenAdd}
                  disabled={disabled}
                >
                  <Plus className="h-4 w-4 mr-2" />
                  Add Variable
                </Button>
              </div>
              
              {customVariables.length > 0 ? (
                <div className="space-y-3">
                  {customVariables.map((variable) => (
                    <VariableCard
                      key={variable.name}
                      variable={variable}
                      onEdit={() => handleOpenEdit(variable)}
                      onDelete={() => handleOpenDelete(variable)}
                      disabled={disabled}
                    />
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-muted-foreground border rounded-lg bg-muted/30">
                  <Sparkles className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No custom variables defined yet.</p>
                  <p className="text-xs mt-1">Add custom variables to extract specific data from calls.</p>
                </div>
              )}
            </div>
          )}

          <JsonSchemaPreview variables={customVariables} />
        </CardContent>
      )}

      <VariableDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        variable={editingVariable}
        onSave={handleSave}
        isSaving={isSaving}
        existingNames={existingNames}
      />

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Variable?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove the variable{" "}
              <code className="font-mono bg-muted px-1 rounded">
                {variableToDelete?.name}
              </code>
              {" "}from structured output configuration.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}
