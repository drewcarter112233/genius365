/**
 * Inspra Tool Registry
 * Registry of Inspra-supported tools with metadata for UI.
 *
 * Inspra uses AgentFunction format with type, name, eventKey, functionPrompt.
 * All tools are mapped to this format during agent sync.
 */

import type { BuiltInToolDefinition } from "@/lib/integrations/function_tools/types"

export const INSPRA_TOOL_REGISTRY: Record<string, BuiltInToolDefinition> = {
  custom_function: {
    key: "custom_function",
    displayName: "Custom Function",
    type: "function",
    category: "custom",
    providers: { vapi: true, retell: true, inspra: true },
    isNative: false,
    description:
      "Create a custom function that calls your webhook or API endpoint.",
    icon: "Code",
  },

  end_call: {
    key: "end_call",
    displayName: "End Call",
    type: "end_call",
    category: "call_control",
    providers: { vapi: false, retell: true, inspra: true },
    isNative: true,
    description: "End the call gracefully when the conversation is complete.",
    icon: "PhoneOff",
  },

  book_appointment: {
    key: "book_appointment",
    displayName: "Book Appointment",
    type: "book_appointment",
    category: "calendar",
    providers: { vapi: true, retell: true, inspra: true },
    isNative: false,
    description: "Book a new appointment on Google Calendar.",
    icon: "CalendarPlus",
  },

  cancel_appointment: {
    key: "cancel_appointment",
    displayName: "Cancel Appointment",
    type: "cancel_appointment",
    category: "calendar",
    providers: { vapi: true, retell: true, inspra: true },
    isNative: false,
    description: "Cancel an existing appointment.",
    icon: "CalendarX",
  },

  reschedule_appointment: {
    key: "reschedule_appointment",
    displayName: "Reschedule Appointment",
    type: "reschedule_appointment",
    category: "calendar",
    providers: { vapi: true, retell: true, inspra: true },
    isNative: false,
    description: "Reschedule an appointment to a new time.",
    icon: "CalendarClock",
  },

  check_availability: {
    key: "check_availability",
    displayName: "Check Availability",
    type: "check_availability",
    category: "calendar",
    providers: { vapi: true, retell: true, inspra: true },
    isNative: false,
    description: "Check available time slots for scheduling.",
    icon: "CalendarCheck",
  },
}

export function getInspraToolsArray(): BuiltInToolDefinition[] {
  return Object.values(INSPRA_TOOL_REGISTRY)
}

export function getInspraToolsByCategory(
  category: string
): BuiltInToolDefinition[] {
  return Object.values(INSPRA_TOOL_REGISTRY).filter(
    (tool) => tool.category === category
  )
}

export function getInspraToolDefinition(
  key: string
): BuiltInToolDefinition | undefined {
  return INSPRA_TOOL_REGISTRY[key]
}

export function isValidInspraTool(key: string): boolean {
  return key in INSPRA_TOOL_REGISTRY
}

export const INSPRA_TOOL_CATEGORIES = {
  custom: {
    key: "custom",
    displayName: "Custom Functions",
    description: "Create custom functions that call your webhooks",
    icon: "Code",
  },
  call_control: {
    key: "call_control",
    displayName: "Call Control",
    description: "Tools for managing call flow",
    icon: "Phone",
  },
  calendar: {
    key: "calendar",
    displayName: "Calendar",
    description: "Appointment scheduling tools",
    icon: "Calendar",
  },
} as const
