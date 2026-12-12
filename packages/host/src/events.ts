import type { ClineMessage, CommandExecutionStatus, McpExecutionStatus } from "@roo-code/types"

/**
 * Events that a task sends to its host. The host shows them to the user. The
 * VS Code extension changes each event into webview messages. CLI v2 shows
 * them in the terminal or sends them to an ACP client.
 *
 * Each event has the ID of the task that sent it.
 */
export type AgentEvent =
	/** The task added a message. */
	| { type: "message.added"; taskId: string; message: ClineMessage }
	/** The task changed a message, for example a partial message that streams. */
	| { type: "message.updated"; taskId: string; message: ClineMessage }
	/** The task asks the user and waits for the answer. Show the ask now. */
	| { type: "ask.pending"; taskId: string; message: ClineMessage }
	/** The task waited for an answer for some time. Tell the user that the task needs input. */
	| { type: "ask.interactionRequired"; taskId: string }
	/** The task stops now. Show its last state before the abort. */
	| { type: "task.aborting"; taskId: string }
	/** The task changed many messages or its other state. Show all of the task again. */
	| { type: "task.updated"; taskId: string }
	/** The queue of user messages for the task changed. */
	| { type: "messageQueue.changed"; taskId: string }
	/** The MCP tools of the task changed. */
	| { type: "mcpTools.changed"; taskId: string }
	/** The task started or finished to condense its context. */
	| { type: "condense.started"; taskId: string }
	| { type: "condense.finished"; taskId: string }
	/** A command that the task runs changed its status or its output. */
	| { type: "command.status"; taskId: string; status: CommandExecutionStatus }
	/** An MCP tool call of the task changed its status or its output. */
	| { type: "mcp.status"; taskId: string; status: McpExecutionStatus }
	/** The checkpoint service is slow to start, or the warning stopped (no `warning`). */
	| {
			type: "checkpoint.warning"
			taskId: string
			warning?: { type: "WAIT_TIMEOUT" | "INIT_TIMEOUT"; timeout: number }
	  }
	/** The current checkpoint changed. */
	| { type: "checkpoint.current"; taskId: string; hash: string; suppressMessage?: boolean }

export type AgentEventType = AgentEvent["type"]

/** Receives the events of tasks. */
export interface AgentEventSink {
	/**
	 * Delivers the event. The task waits for the returned promise when the
	 * order of the UI updates is important.
	 */
	emitAgentEvent(event: AgentEvent): Promise<void>
}
