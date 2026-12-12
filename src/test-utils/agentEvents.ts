import { type Mock, vi } from "vitest"

import type { AgentEvent, AgentEventSink } from "@roo-code/host"

import { type AgentEventWebviewTarget, deliverAgentEvent } from "../core/webview/agentEventAdapter"

type WebviewMethod = keyof AgentEventWebviewTarget

/** A provider double. It can have only some of the webview methods. */
type PartialWebviewDouble = { [K in WebviewMethod]?: unknown }

export type WithAgentEvents<T> = T & { emitAgentEvent: Mock<AgentEventSink["emitAgentEvent"]> }

/**
 * Adds `emitAgentEvent` to a provider double. The method sends each event
 * through the real webview adapter to the webview methods of the double, so
 * tests can examine the same webview calls as before the agent events.
 *
 * The adapter reads each method when the event comes, so a test can replace
 * a method after this call. A method that the double does not have does
 * nothing. A method that returns no promise gives a resolved promise.
 */
export function withAgentEvents<T extends PartialWebviewDouble>(double: T): WithAgentEvents<T> {
	const call = (name: WebviewMethod, ...args: unknown[]): Promise<void> => {
		const method = double[name]
		if (typeof method !== "function") {
			return Promise.resolve()
		}
		try {
			return Promise.resolve(method.apply(double, args)).then(() => undefined)
		} catch (error) {
			return Promise.reject(error instanceof Error ? error : new Error(String(error)))
		}
	}
	const target: AgentEventWebviewTarget = {
		postMessageToWebview: (message) => call("postMessageToWebview", message),
		postStateToWebviewThrottled: () => call("postStateToWebviewThrottled"),
		flushPostStateToWebviewThrottled: () => call("flushPostStateToWebviewThrottled"),
		postStateToWebviewWithoutTaskHistory: () => call("postStateToWebviewWithoutTaskHistory"),
		postStateToWebviewWithoutClineMessages: () => call("postStateToWebviewWithoutClineMessages"),
	}
	const emitAgentEvent = vi.fn<AgentEventSink["emitAgentEvent"]>((event: AgentEvent) =>
		deliverAgentEvent(target, event),
	)
	return Object.assign(double, { emitAgentEvent })
}
