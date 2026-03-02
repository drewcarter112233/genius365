/**
 * Business Hours Utilities
 *
 * Shared timezone-aware business hours checking for all providers.
 * Extracted from provider-specific modules so VAPI, Retell, and Inspra
 * all use the same logic.
 */

import type { BusinessHoursConfig } from "@/types/database.types"

type DayOfWeek =
  | "sunday"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday"

const DAY_ORDER: DayOfWeek[] = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
]

const DAY_NAMES: Record<DayOfWeek, string> = {
  sunday: "Sunday",
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
}

function getCurrentTimeParts(timezone: string) {
  const now = new Date()
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    weekday: "long",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  const parts = formatter.formatToParts(now)

  const weekday = parts
    .find((p) => p.type === "weekday")
    ?.value?.toLowerCase() as DayOfWeek
  const hour = parts.find((p) => p.type === "hour")?.value || "00"
  const minute = parts.find((p) => p.type === "minute")?.value || "00"

  return { weekday, currentTime: `${hour}:${minute}`, now }
}

/**
 * Check whether the current time falls within configured business hours.
 * Returns true if business hours are disabled or not configured.
 */
export function isWithinBusinessHours(
  config: BusinessHoursConfig | null | undefined,
  timezone: string = "Australia/Melbourne"
): boolean {
  if (!config || !config.enabled) return true

  try {
    const { weekday, currentTime } = getCurrentTimeParts(timezone)
    const slots = config.schedule[weekday] || []

    if (slots.length === 0) return false

    return slots.some(
      (slot) => currentTime >= slot.start && currentTime <= slot.end
    )
  } catch (error) {
    console.error("[BusinessHours] Error checking:", error)
    return true
  }
}

/**
 * Get the next upcoming business hours window as a Date object.
 */
export function getNextBusinessHourWindow(
  config: BusinessHoursConfig | null | undefined,
  timezone: string = "Australia/Melbourne"
): Date | null {
  if (!config || !config.enabled) return null

  try {
    const { weekday, currentTime, now } = getCurrentTimeParts(timezone)
    const todayIndex = DAY_ORDER.indexOf(weekday)

    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const dayIndex = (todayIndex + dayOffset) % 7
      const dayName = DAY_ORDER[dayIndex]
      if (!dayName) continue
      const slots = config.schedule[dayName] || []
      if (slots.length === 0) continue

      const sortedSlots = [...slots].sort((a, b) =>
        a.start.localeCompare(b.start)
      )

      for (const slot of sortedSlots) {
        if (dayOffset === 0) {
          if (currentTime < slot.start) {
            const result = new Date(now)
            result.setDate(result.getDate() + dayOffset)
            return result
          }
          if (currentTime >= slot.start && currentTime <= slot.end) {
            return now
          }
          continue
        } else {
          const result = new Date(now)
          result.setDate(result.getDate() + dayOffset)
          return result
        }
      }
    }

    return null
  } catch (error) {
    console.error("[BusinessHours] Error calculating next window:", error)
    return null
  }
}

/**
 * Get the next business hours slot info for display purposes.
 */
export function getNextBusinessHoursInfo(
  config: BusinessHoursConfig | null | undefined,
  timezone: string = "Australia/Melbourne"
): { dayName: string; startTime: string } | null {
  if (!config || !config.enabled) return null

  try {
    const { weekday, currentTime } = getCurrentTimeParts(timezone)
    const todayIndex = DAY_ORDER.indexOf(weekday)

    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      const dayIndex = (todayIndex + dayOffset) % 7
      const dayName = DAY_ORDER[dayIndex]
      if (!dayName) continue
      const slots = config.schedule[dayName] || []
      if (slots.length === 0) continue

      const sortedSlots = [...slots].sort((a, b) =>
        a.start.localeCompare(b.start)
      )

      for (const slot of sortedSlots) {
        if (dayOffset === 0) {
          if (currentTime < slot.start) {
            return { dayName: "Today", startTime: slot.start }
          }
          if (currentTime >= slot.start && currentTime <= slot.end) {
            return null
          }
          continue
        } else if (dayOffset === 1) {
          return { dayName: "Tomorrow", startTime: slot.start }
        } else {
          return {
            dayName: DAY_NAMES[dayName] ?? dayName,
            startTime: slot.start,
          }
        }
      }
    }

    return null
  } catch (error) {
    console.error("[BusinessHours] Error:", error)
    return null
  }
}
