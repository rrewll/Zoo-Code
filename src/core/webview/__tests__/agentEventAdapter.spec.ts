import type { AgentEvent } from "@roo-code/host"
import type { ClineMessage } from "@roo-code/types"

import { type AgentEventWebviewTarget, deliverAgentEvent } from "../agentEventAdapter"

const taskId = "task-1"
const message: ClineMessage = { ts: 1, type: "say", say: "text", text: "hello" }
const askMessage: ClineMessage = { ts: 2, type: "ask", ask: "followup", text: "why?" }

function makeTarget() {
	return {
		postMessageToWebview: vi.fn<AgentEventWebviewTarget["postMessageToWebview"]>().mockResolvedValue(undefined),
		postStateToWebviewThrottled: vi
			.fn<AgentEventWebviewTarget["postStateToWebviewThrottled"]>()
			.mockResolvedValue(undefined),
		flushPostStateToWebviewThrottled: vi
			.fn<AgentEventWebviewTarget["flushPostStateToWebviewThrottled"]>()
			.mockResolvedValue(undefined),
		postStateToWebviewWithoutTaskHistory: vi
			.fn<AgentEventWebviewTarget["postStateToWebviewWithoutTaskHistory"]>()
			.mockResolvedValue(undefined),
		postStateToWebviewWithoutClineMessages: vi
			.fn<AgentEventWebviewTarget["postStateToWebviewWithoutClineMessages"]>()
			.mockResolvedValue(undefined),
	} satisfies AgentEventWebviewTarget
}

type Target = ReturnType<typeof makeTarget>
type StateMethod = Exclude<keyof Target, "postMessageToWebview">

describe("deliverAgentEvent", () => {
	it.each<[AgentEvent, StateMethod]>([
		[{ type: "message.added", taskId, message }, "postStateToWebviewThrottled"],
		[{ type: "messageQueue.changed", taskId }, "postStateToWebviewThrottled"],
		[{ type: "ask.pending", taskId, message: askMessage }, "flushPostStateToWebviewThrottled"],
		[{ type: "task.aborting", taskId }, "flushPostStateToWebviewThrottled"],
		[{ type: "task.updated", taskId }, "postStateToWebviewWithoutTaskHistory"],
		[{ type: "mcpTools.changed", taskId }, "postStateToWebviewWithoutClineMessages"],
	])("sends the state for %o with %s", async (event, method) => {
		const target = makeTarget()

		await deliverAgentEvent(target, event)

		expect(target[method]).toHaveBeenCalledOnce()
		expect(target[method]).toHaveBeenCalledWith()
		const otherCalled = (Object.keys(target) as (keyof Target)[])
			.filter((name) => name !== method)
			.filter((name) => target[name].mock.calls.length > 0)
		expect(otherCalled).toEqual([])
	})

	it.each<[AgentEvent, unknown]>([
		[
			{ type: "message.updated", taskId, message },
			{ type: "messageUpdated", clineMessage: message },
		],
		[{ type: "ask.interactionRequired", taskId }, { type: "interactionRequired" }],
		[
			{ type: "condense.started", taskId },
			{ type: "condenseTaskContextStarted", text: taskId },
		],
		[
			{ type: "condense.finished", taskId },
			{ type: "condenseTaskContextResponse", text: taskId },
		],
		[
			{ type: "command.status", taskId, status: { executionId: "e1", status: "output", output: "ok" } },
			{
				type: "commandExecutionStatus",
				text: JSON.stringify({ executionId: "e1", status: "output", output: "ok" }),
			},
		],
		[
			{
				type: "mcp.status",
				taskId,
				status: { executionId: "m1", status: "started", serverName: "s", toolName: "t" },
			},
			{
				type: "mcpExecutionStatus",
				text: JSON.stringify({ executionId: "m1", status: "started", serverName: "s", toolName: "t" }),
			},
		],
		[
			{ type: "checkpoint.warning", taskId, warning: { type: "WAIT_TIMEOUT", timeout: 5 } },
			{ type: "checkpointInitWarning", checkpointWarning: { type: "WAIT_TIMEOUT", timeout: 5 } },
		],
		[
			{ type: "checkpoint.warning", taskId },
			{ type: "checkpointInitWarning", checkpointWarning: undefined },
		],
		[
			{ type: "checkpoint.current", taskId, hash: "abc" },
			{ type: "currentCheckpointUpdated", text: "abc" },
		],
		[
			{ type: "checkpoint.current", taskId, hash: "abc", suppressMessage: true },
			{ type: "currentCheckpointUpdated", text: "abc", suppressMessage: true },
		],
		[
			{ type: "checkpoint.current", taskId, hash: "abc", suppressMessage: false },
			{ type: "currentCheckpointUpdated", text: "abc", suppressMessage: false },
		],
	])("sends the webview message for %o", async (event, expected) => {
		const target = makeTarget()

		await deliverAgentEvent(target, event)

		expect(target.postMessageToWebview.mock.calls).toStrictEqual([[expected]])
		expect(target.postStateToWebviewThrottled).not.toHaveBeenCalled()
		expect(target.flushPostStateToWebviewThrottled).not.toHaveBeenCalled()
	})

	it("starts the update before it returns, so the order of the events stays", () => {
		const target = makeTarget()

		void deliverAgentEvent(target, { type: "message.added", taskId, message })
		void deliverAgentEvent(target, { type: "message.updated", taskId, message })

		expect(target.postStateToWebviewThrottled).toHaveBeenCalledOnce()
		expect(target.postMessageToWebview).toHaveBeenCalledOnce()
		expect(target.postStateToWebviewThrottled.mock.invocationCallOrder[0]).toBeLessThan(
			target.postMessageToWebview.mock.invocationCallOrder[0],
		)
	})

	it("gives the rejection of the webview call to the caller", async () => {
		const target = makeTarget()
		const failure = new Error("webview gone")
		target.postMessageToWebview.mockRejectedValueOnce(failure)

		await expect(deliverAgentEvent(target, { type: "ask.interactionRequired", taskId })).rejects.toBe(failure)
	})

	it("rejects an unknown event", async () => {
		const target = makeTarget()
		// An event from a newer host can have a type that this adapter does not know.
		const unknownEvent = JSON.parse('{"type":"future.event","taskId":"task-1"}') as AgentEvent

		await expect(deliverAgentEvent(target, unknownEvent)).rejects.toThrow("Unknown agent event")
		expect(target.postMessageToWebview).not.toHaveBeenCalled()
	})
})
