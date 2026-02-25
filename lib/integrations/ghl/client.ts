/**
 * GoHighLevel API Client
 *
 * Handles communication with the GoHighLevel API for:
 * - Contact management (search/create)
 * - Calendar operations (availability check/event creation)
 *
 * API Documentation: https://highlevel.stoplight.io/docs/integrations
 */

// ============================================================================
// CONFIGURATION
// ============================================================================

const GHL_API_BASE_URL = "https://services.leadconnectorhq.com"

// ============================================================================
// TYPES
// ============================================================================

export interface GhlApiResponse<T = unknown> {
  success: boolean
  data?: T
  error?: string
  statusCode?: number
}

export interface GhlContact {
  id: string
  locationId: string
  firstName?: string
  lastName?: string
  name?: string
  email?: string
  phone?: string
  companyName?: string
  dateAdded?: string
  tags?: string[]
  customFields?: Record<string, unknown>
}

export interface GhlContactSearchResult {
  contacts: GhlContact[]
  total: number
}

export interface GhlFreeSlot {
  slots: string[]
}

export interface GhlCalendarEvent {
  id: string
  calendarId: string
  locationId: string
  contactId: string
  title: string
  startTime: string
  endTime: string
  status: string
}

// ============================================================================
// API CLIENT HELPERS
// ============================================================================

async function callGhlApi<T>(
  apiKey: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  endpoint: string,
  body?: unknown,
  queryParams?: Record<string, string>
): Promise<GhlApiResponse<T>> {
  let url = `${GHL_API_BASE_URL}${endpoint}`

  if (queryParams) {
    const params = new URLSearchParams(queryParams)
    url = `${url}?${params.toString()}`
  }

  console.log(`[GhlClient] ${method} ${endpoint}`)

  try {
    const headers: Record<string, string> = {
      "Authorization": `Bearer ${apiKey}`,
      "Version": "2021-07-28",
      "Content-Type": "application/json",
    }

    const response = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    })

    console.log(`[GhlClient] Response status: ${response.status}`)

    let responseData: T | undefined
    const contentType = response.headers.get("content-type")

    if (contentType?.includes("application/json")) {
      try {
        responseData = await response.json()
      } catch {
        // Empty response
      }
    }

    if (!response.ok) {
      const errorMessage =
        typeof responseData === "object" && responseData !== null && "message" in responseData
          ? String((responseData as Record<string, unknown>).message)
          : `GHL API error: ${response.status} ${response.statusText}`

      console.error(`[GhlClient] Error:`, errorMessage)

      return {
        success: false,
        error: errorMessage,
        statusCode: response.status,
        data: responseData,
      }
    }

    return {
      success: true,
      statusCode: response.status,
      data: responseData,
    }
  } catch (error) {
    console.error(`[GhlClient] Error calling ${endpoint}:`, error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error",
    }
  }
}

// ============================================================================
// CONTACT OPERATIONS
// ============================================================================

export interface GetContactParams {
  email?: string
  phone?: string
}

/**
 * Search for a contact by email or phone number
 * At least one of email or phone must be provided
 */
export async function getContact(
  apiKey: string,
  locationId: string,
  params: GetContactParams
): Promise<GhlApiResponse<GhlContactSearchResult>> {
  const { email, phone } = params

  if (!email && !phone) {
    return {
      success: false,
      error: "At least one of email or phone is required",
    }
  }

  console.log(`[GhlClient] Searching contact in location ${locationId}`)
  console.log(`[GhlClient] Search params: email=${email || "N/A"}, phone=${phone || "N/A"}`)

  const queryParams: Record<string, string> = {
    locationId,
  }

  if (email) {
    queryParams.email = email
  }
  if (phone) {
    queryParams.phone = phone
  }

  return callGhlApi<GhlContactSearchResult>(
    apiKey,
    "GET",
    "/contacts/",
    undefined,
    queryParams
  )
}

export interface CreateContactParams {
  firstName: string
  lastName?: string
  email?: string
  phone?: string
  companyName?: string
  tags?: string[]
  customFields?: Array<{ id: string; value: string }>
}

/**
 * Create a new contact in GoHighLevel
 */
export async function createContact(
  apiKey: string,
  locationId: string,
  params: CreateContactParams
): Promise<GhlApiResponse<{ contact: GhlContact }>> {
  console.log(`[GhlClient] Creating contact in location ${locationId}`)
  console.log(`[GhlClient] Contact: ${params.firstName} ${params.lastName || ""}`)

  const body: Record<string, unknown> = {
    locationId,
    firstName: params.firstName,
  }

  if (params.lastName) body.lastName = params.lastName
  if (params.email) body.email = params.email
  if (params.phone) body.phone = params.phone
  if (params.companyName) body.companyName = params.companyName
  if (params.tags) body.tags = params.tags
  if (params.customFields) body.customFields = params.customFields

  return callGhlApi<{ contact: GhlContact }>(
    apiKey,
    "POST",
    "/contacts/",
    body
  )
}

// ============================================================================
// CALENDAR OPERATIONS
// ============================================================================

export interface CheckAvailabilityParams {
  startDate: number // Epoch milliseconds
  endDate: number // Epoch milliseconds
  timezone: string
}

/**
 * Check calendar availability for a given date range
 * Returns available time slots
 */
export async function checkAvailability(
  apiKey: string,
  calendarId: string,
  params: CheckAvailabilityParams
): Promise<GhlApiResponse<GhlFreeSlot>> {
  const { startDate, endDate, timezone } = params

  console.log(`[GhlClient] Checking availability for calendar ${calendarId}`)
  console.log(`[GhlClient] Date range: ${new Date(startDate).toISOString()} - ${new Date(endDate).toISOString()}`)
  console.log(`[GhlClient] Timezone: ${timezone}`)

  const queryParams: Record<string, string> = {
    startDate: startDate.toString(),
    endDate: endDate.toString(),
    timezone,
  }

  return callGhlApi<GhlFreeSlot>(
    apiKey,
    "GET",
    `/calendars/${calendarId}/free-slots`,
    undefined,
    queryParams
  )
}

export interface CreateEventParams {
  contactId: string
  title: string
  startTime: string // ISO 8601 format
  endTime: string // ISO 8601 format
  meetingLocationType?: string
  appointmentStatus?: string
}

/**
 * Create a calendar event/appointment
 */
export async function createEvent(
  apiKey: string,
  calendarId: string,
  params: CreateEventParams
): Promise<GhlApiResponse<GhlCalendarEvent>> {
  console.log(`[GhlClient] Creating event on calendar ${calendarId}`)
  console.log(`[GhlClient] Event: ${params.title} for contact ${params.contactId}`)
  console.log(`[GhlClient] Time: ${params.startTime} - ${params.endTime}`)

  const body: Record<string, unknown> = {
    calendarId,
    contactId: params.contactId,
    title: params.title,
    startTime: params.startTime,
    endTime: params.endTime,
    meetingLocationType: params.meetingLocationType || "default",
    appointmentStatus: params.appointmentStatus || "new",
  }

  return callGhlApi<GhlCalendarEvent>(
    apiKey,
    "POST",
    "/calendars/events/appointments",
    body
  )
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Format contact response for VAPI tool result
 */
export function formatContactResponse(contact: GhlContact | null): Record<string, unknown> {
  if (!contact) {
    return {
      found: false,
      message: "No contact found matching the search criteria",
    }
  }

  return {
    found: true,
    contactId: contact.id,
    firstName: contact.firstName || "",
    lastName: contact.lastName || "",
    email: contact.email || "",
    phone: contact.phone || "",
    companyName: contact.companyName || "",
  }
}

/**
 * Format availability response for VAPI tool result
 */
export function formatAvailabilityResponse(slots: string[]): Record<string, unknown> {
  if (!slots || slots.length === 0) {
    return {
      available: false,
      message: "No available time slots found for the requested date range",
      slots: [],
    }
  }

  return {
    available: true,
    slotsCount: slots.length,
    slots,
    message: `Found ${slots.length} available time slot${slots.length === 1 ? "" : "s"}`,
  }
}

/**
 * Format event creation response for VAPI tool result
 */
export function formatEventResponse(event: GhlCalendarEvent): Record<string, unknown> {
  return {
    success: true,
    eventId: event.id,
    title: event.title,
    startTime: event.startTime,
    endTime: event.endTime,
    status: event.status,
    message: "Appointment successfully booked",
  }
}
