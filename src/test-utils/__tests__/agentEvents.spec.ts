import { withAgentEvents } from "../agentEvents"

describe("withAgentEvents", () => {
	it("sends events through the webview adapter to the methods of the double", async () => {
		const double = withAgentEvents({
			postMessageToWebview: vi.fn().mockResolvedValue(undefined),
			postStateToWebviewThrottled: vi.fn().mockResolvedValue(undefined),
		})

		await double.emitAgentEvent({ type: "ask.interactionRequired", taskId: "t" })
		await double.emitAgentEvent({ type: "messageQueue.changed", taskId: "t" })

		expect(double.emitAgentEvent).toHaveBeenCalledTimes(2)
		expect(double.postMessageToWebview).toHaveBeenCalledWith({ type: "interactionRequired" })
		expect(double.postStateToWebviewThrottled).toHaveBeenCalledOnce()
	})

	it("reads a method when the event comes, so a test can replace it later", async () => {
		const double = withAgentEvents({ postMessageToWebview: vi.fn() })
		const replacement = vi.fn().mockResolvedValue(undefined)
		double.postMessageToWebview = replacement

		await double.emitAgentEvent({ type: "condense.finished", taskId: "t" })

		expect(replacement).toHaveBeenCalledWith({ type: "condenseTaskContextResponse", text: "t" })
	})

	it("resolves when the double does not have the method or the method returns no promise", async () => {
		const double = withAgentEvents({ postMessageToWebview: vi.fn() })

		await expect(double.emitAgentEvent({ type: "task.updated", taskId: "t" })).resolves.toBeUndefined()
		await expect(double.emitAgentEvent({ type: "condense.started", taskId: "t" })).resolves.toBeUndefined()
	})

	it("rejects when the method of the double throws", async () => {
		const failure = new Error("webview gone")
		const double = withAgentEvents({
			postMessageToWebview: vi.fn(() => {
				throw failure
			}),
		})

		await expect(double.emitAgentEvent({ type: "condense.started", taskId: "t" })).rejects.toBe(failure)
	})
})
