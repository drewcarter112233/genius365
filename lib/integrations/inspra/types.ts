/**
 * Inspra API Types
 * TypeScript interfaces for all Inspra API request/response schemas.
 * Based on Inspra Public API v1.0.0 (OAS 3.1.0)
 */

// ============================================================================
// AGENT TYPES
// ============================================================================

export interface InspraAgentFunction {
  type: string
  name: string
  label: string
  eventKey: string
  functionPrompt: string
  phoneNumber?: string | null
  responseFormating?: string | null
  callOutcome?: string | null
  customFunctionName?: string | null
  customFunctionDescription?: string | null
  apiMethod?: string | null
  apiUrl?: string | null
  headers?: Record<string, string> | null
  openApiSchema?: string | null
  postBody?: string | null
  calApiKey?: string | null
  calEventTypeId?: string | null
  calTimezone?: string | null
}

export interface InspraWebhook {
  type: string
  url: string
  body?: string | null
  isGetTab?: boolean | null
  listHeaders?: InspraWebhookHeader[] | null
  triggerCondition?: string | null
  emailBody?: string | null
  emailSubject?: string | null
  messageContent?: string | null
  phoneNumber?: string[] | null
  smsName?: string | null
}

export interface InspraWebhookHeader {
  title?: string | null
  answer?: string | null
  isTrue?: boolean | null
}

export interface InspraKnowledgeDocument {
  docId?: string | null
  title: string
  urlPath: string
  category?: string | null
  description?: string | null
  uploadedAt?: unknown | null
}

/** Payload for creating a new Inspra agent via POST /agent/ */
export interface InspraAgentCreate {
  agentName: string
  agentCallType?: string
  prompt: string
  firstSay: string
  llmModel?: string
  voiceId: string
  voiceSource?: string
  functions?: InspraAgentFunction[]
  webhooks?: InspraWebhook[]
  knowledge?: InspraKnowledgeDocument[]
}

/** Payload for updating an existing Inspra agent via PATCH /agent/{agent_id} */
export interface InspraAgentUpdate {
  agentName?: string | null
  prompt?: string | null
  firstSay?: string | null
  llmModel?: string | null
  voiceId?: string | null
  functions?: InspraAgentFunction[] | null
  webhooks?: InspraWebhook[] | null
  knowledge?: InspraKnowledgeDocument[] | null
}

/** Inspra agent model returned in API responses */
export interface InspraAgent {
  docId: string
  agentName: string
  agentCallType?: string
  prompt?: string
  firstSay?: string
  llmModel?: string
  voiceId?: string
  voiceSource?: string
  functions?: InspraAgentFunction[]
  webhooks?: InspraWebhook[]
  knowledge?: InspraKnowledgeDocument[]
}

/** Wrapped response for a single agent */
export interface InspraAgentResponse {
  success: boolean
  data: InspraAgent
}

/** Wrapped response for agent list */
export interface InspraAgentListResponse {
  success: boolean
  data: InspraAgent[]
  total: number
}

/** Wrapped response for agent deletion */
export interface InspraAgentDeleteResponse {
  success: boolean
  message: string
}

// ============================================================================
// CALL TYPES
// ============================================================================

export interface InspraCustomer {
  number: string
}

/** Payload for creating a new outbound call via POST /call */
export interface InspraCallCreate {
  agentId: string
  cli: string
  phone: string
  batchRef?: string
  type?: string
  variables?: Record<string, unknown> | null
}

/** Inspra call model returned on creation */
export interface InspraCall {
  id?: string
  agentId: string
  phoneNumber: string
  type?: string
  createdAt: string
  updatedAt: string
  cost?: number
  customer: InspraCustomer
  status?: string
}

/** Wrapped response for call creation */
export interface InspraCallResponse {
  success: boolean
  data: InspraCall
}

export interface InspraCallAnalysis {
  dispositionStatus?: string | null
  disposition?: string[] | null
  summary?: string | null
  customerSentiments?: string[] | null
  qa?: InspraQA | null
}

export interface InspraQA {
  overallScore?: number | null
  catalogues?: unknown[] | null
}

export interface InspraSayEvent {
  end?: number | null
  role?: string | null
  start?: number | null
  text?: string | null
}

/** Inspra call log with full details (transcript, recording, analysis) */
export interface InspraCallLog {
  id?: string | null
  type?: string | null
  status?: string | null
  agentId?: string | null
  agentName?: string | null
  workspaceId?: string | null
  batchId?: string | null
  inspraPhone?: string | null
  customerPhone?: string | null
  variables?: Record<string, unknown> | null
  webhookUrl?: string[] | null
  metadata?: Record<string, unknown> | null
  duration?: number | null
  transcript?: InspraSayEvent[] | null
  events?: InspraEvent[] | null
  recordingUrl?: string | null
  callAnalysisCriteria?: unknown[] | null
  callAnalysis?: InspraCallAnalysis | null
  createdAt?: string | null
  updatedAt?: string | null
  connectedAt?: string | null
  endedAt?: string | null
}

export interface InspraEvent {
  content?: string | null
  role?: string | null
  words?: unknown[] | null
}

/** Wrapped response for a single call log */
export interface InspraCallLogResponse {
  success: boolean
  data: InspraCallLog
}

/** Wrapped response for call log list */
export interface InspraCallLogListResponse {
  success: boolean
  data: InspraCallLog[]
}

// ============================================================================
// BATCH TYPES
// ============================================================================

export interface InspraBatchCallItem {
  phone: string
  variables?: Record<string, unknown> | null
}

export interface InspraBusinessHour {
  day: string
  timeStart: string
  timeEnd: string
  isActive?: boolean
}

/** Payload for creating a new batch via POST /batch */
export interface InspraBatchCreate {
  agentId: string
  cli: string
  batchRef?: string
  nbf?: string | null
  exp?: string | null
  blockRules?: string[] | null
  businessHours?: InspraBusinessHour[] | null
  baseUrl?: string | null
  callList: InspraBatchCallItem[]
}

/** Inspra batch model returned in API responses */
export interface InspraBatch {
  id: string
  agentId: string
  cli: string
  batchRef: string
  totalCalls: number
  status?: string
  createdAt: string
  updatedAt: string
}

/** Payload for batch actions (terminate, pause, resume) */
export interface InspraBatchAction {
  agentId: string
  batchRef: string
}

/** Wrapped response for batch creation */
export interface InspraBatchResponse {
  success: boolean
  data: InspraBatch
}

/** Wrapped response for batch actions */
export interface InspraBatchActionResponse {
  success: boolean
  data: Record<string, unknown>
}

// ============================================================================
// ERROR TYPES
// ============================================================================

export interface InspraValidationError {
  loc: (string | number)[]
  msg: string
  type: string
  input?: unknown
  ctx?: Record<string, unknown>
}

export interface InspraHTTPValidationError {
  detail?: InspraValidationError[]
}
