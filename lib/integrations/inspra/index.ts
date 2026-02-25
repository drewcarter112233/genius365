/**
 * Inspra Integration
 * Provider adapter for Inspra AI voice agent platform.
 */

// Types
export type {
  InspraAgentCreate,
  InspraAgentUpdate,
  InspraAgent,
  InspraAgentResponse,
  InspraAgentDeleteResponse,
  InspraAgentFunction,
  InspraWebhook,
  InspraCallCreate,
  InspraCall,
  InspraCallResponse,
  InspraCallLog,
  InspraCallLogResponse,
  InspraBatchCreate,
  InspraBatch,
  InspraBatchResponse,
  InspraBatchAction,
  InspraBatchActionResponse,
} from "./types"

// Agent CRUD
export {
  createInspraAgent,
  updateInspraAgent,
  deleteInspraAgent,
  getInspraAgent,
} from "./agent/config"
export type { InspraApiResult } from "./agent/config"

// Agent Mapper
export { mapToInspra, mapToInspraUpdate, mapFromInspra } from "./agent/mapper"
export type { InspraAgentInternalUpdate } from "./agent/mapper"

// Agent Sync
export { safeInspraSync, shouldSyncToInspra } from "./agent/sync"
export type { InspraSyncResult, SyncOperation } from "./agent/sync"

// Response processing
export {
  processInspraResponse,
  processInspraDeleteResponse,
} from "./agent/response"

// Calls
export {
  createInspraOutboundCall,
  getInspraCallDetails,
  listInspraCalls,
  pollInspraCallUntilReady,
  mapInspraCallToConversation,
} from "./calls"
export type {
  InspraOutboundCallParams,
  InspraOutboundCallResponse,
  InspraGetCallResponse,
  InspraListCallsResponse,
  InspraListCallsParams,
} from "./calls"

// Batch Calls
export {
  createInspraBatch,
  terminateInspraBatch,
  pauseInspraBatch,
  resumeInspraBatch,
} from "./batch-calls"
export type {
  InspraBatchResult,
  InspraBatchActionResult,
  CreateInspraBatchParams,
} from "./batch-calls"
