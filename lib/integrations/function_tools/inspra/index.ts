/**
 * Inspra Function Tools
 * Main entry point for Inspra tool integrations.
 *
 * Inspra uses AgentFunction format: { type, name, label, eventKey, functionPrompt, ... }
 * Internal FunctionTool format is mapped to this during agent sync.
 */

export * from "./types"
export * from "./mapper"
export * from "./registry"
