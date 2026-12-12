/**
 * Deterministic mock model for the CLI v1 integration cases.
 *
 * The cases test the CLI stream protocol (start, message, cancel, queue, shutdown, resume),
 * not model quality. This mock answers the case prompts with fixed tool calls, so the cases
 * run without an API key and give the same result each time:
 *
 * - "Run exactly this command ...: <command>. After it finishes ..." gets an execute_command call.
 *   The real command (for example `sleep 12`) keeps the task busy, so cancel and queue cases
 *   have time to act.
 * - Any other turn gets attempt_completion with the reply that the prompt asks for
 *   (`reply with only "2"`, `Respond with exactly IMAGE-QUEUED`, and similar).
 * - A request without tools (for example a task title request) gets plain text.
 */

import { randomBytes } from "node:crypto"

import { LLMock, type ChatCompletionRequest, type ChatMessage, type FixtureResponse } from "@copilotkit/aimock"

const COMMAND_PATTERN = /Run exactly this command[^:]*:\s*(.+?)\.\s+After it finishes/s
const REPLY_PATTERN = /(?:reply|respond) with (?:only|exactly) (?:"([^"]+)"|([A-Za-z0-9-]+))/i
const DEFAULT_REPLY = "OK"

function messageText(message: ChatMessage | undefined): string {
	const content: unknown = message?.content

	if (typeof content === "string") {
		return content
	}

	if (!Array.isArray(content)) {
		return ""
	}

	return content
		.map((part: unknown) =>
			typeof part === "object" && part !== null && "text" in part && typeof part.text === "string"
				? part.text
				: "",
		)
		.join("\n")
}

function requestedReply(text: string): string | undefined {
	const match = REPLY_PATTERN.exec(text)
	return match ? (match[1] ?? match[2]) : undefined
}

/**
 * Chooses the mock response for one chat completion request.
 * `nextId` gives a unique tool call id for each call.
 */
export function mockResponse(req: ChatCompletionRequest, nextId: () => string): FixtureResponse {
	if (!req.tools || req.tools.length === 0) {
		return { content: "Integration test task" }
	}

	const messages = req.messages ?? []
	const last = messages.at(-1)
	const lastText = messageText(last)

	if (last?.role === "user") {
		const command = COMMAND_PATTERN.exec(lastText)?.[1]

		if (command) {
			return {
				toolCalls: [{ name: "execute_command", arguments: JSON.stringify({ command }), id: nextId() }],
			}
		}
	}

	// A tool result turn answers the instruction of the latest user message.
	const lastUser = [...messages].reverse().find((message) => message.role === "user")
	const reply = requestedReply(lastText) ?? requestedReply(messageText(lastUser)) ?? DEFAULT_REPLY

	return {
		toolCalls: [{ name: "attempt_completion", arguments: JSON.stringify({ result: reply }), id: nextId() }],
	}
}

export interface StartedMockLlm {
	/** Base URL of the mock server, without a path. */
	url: string
	/** API key that the mock server accepts. */
	apiKey: string
	stop(): Promise<void>
}

export async function startMockLlm(): Promise<StartedMockLlm> {
	const apiKey = randomBytes(32).toString("hex")
	const mock = new LLMock({ port: 0, auth: { apiKeys: [apiKey] } })
	let counter = 0
	const nextId = () => `call_cli_integration_${++counter}`

	mock.addFixture({
		match: { predicate: () => true },
		response: (req) => mockResponse(req, nextId),
	})

	await mock.start()

	return { url: mock.url, apiKey, stop: () => mock.stop() }
}
