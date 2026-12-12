import type { AgentEvent } from "@roo-code/host"
import type { ExtensionMessage } from "@roo-code/types"

/** The webview updates that the adapter uses. `ClineProvider` has them. */
export interface AgentEventWebviewTarget {
	postMessageToWebview(message: ExtensionMessage): Promise<void>
	postStateToWebviewThrottled(): Promise<void>
	flushPostStateToWebviewThrottled(): Promise<void>
	postStateToWebviewWithoutTaskHistory(): Promise<void>
	postStateToWebviewWithoutClineMessages(): Promise<void>
}

/**
 * Changes an agent event into the webview update that the task made before
 * the agent events existed. The webview protocol does not change.
 *
 * The function starts the update before it returns, so the order of the
 * updates is the same as the order of the events.
 */
export function deliverAgentEvent(target: AgentEventWebviewTarget, event: AgentEvent): Promise<void> {
	switch (event.type) {
		case "message.added":
		case "messageQueue.changed":
			return target.postStateToWebviewThrottled()
		case "ask.pending":
		case "task.aborting":
			return target.flushPostStateToWebviewThrottled()
		case "task.updated":
			return target.postStateToWebviewWithoutTaskHistory()
		case "mcpTools.changed":
			return target.postStateToWebviewWithoutClineMessages()
		case "message.updated":
			return target.postMessageToWebview({ type: "messageUpdated", clineMessage: event.message })
		case "ask.interactionRequired":
			return target.postMessageToWebview({ type: "interactionRequired" })
		case "condense.started":
			return target.postMessageToWebview({ type: "condenseTaskContextStarted", text: event.taskId })
		case "condense.finished":
			return target.postMessageToWebview({ type: "condenseTaskContextResponse", text: event.taskId })
		case "command.status":
			return target.postMessageToWebview({ type: "commandExecutionStatus", text: JSON.stringify(event.status) })
		case "mcp.status":
			return target.postMessageToWebview({ type: "mcpExecutionStatus", text: JSON.stringify(event.status) })
		case "checkpoint.warning":
			return target.postMessageToWebview({ type: "checkpointInitWarning", checkpointWarning: event.warning })
		case "checkpoint.current": {
			if (event.suppressMessage === undefined) {
				return target.postMessageToWebview({ type: "currentCheckpointUpdated", text: event.hash })
			}
			// ExtensionMessage has no suppressMessage field, but the extension sent it
			// before the agent events existed. Keep the same payload.
			const message = {
				type: "currentCheckpointUpdated" as const,
				text: event.hash,
				suppressMessage: event.suppressMessage,
			}
			return target.postMessageToWebview(message)
		}
		default: {
			const unknownEvent: never = event
			return Promise.reject(new Error(`Unknown agent event: ${JSON.stringify(unknownEvent)}`))
		}
	}
}
