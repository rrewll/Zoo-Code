import type { ChatCompletionRequest, ChatMessage } from "@copilotkit/aimock"

import { mockResponse } from "../mock-llm"

const TOOLS = [{ type: "function", function: { name: "attempt_completion" } }] as ChatCompletionRequest["tools"]

function request(messages: ChatMessage[], tools = TOOLS): ChatCompletionRequest {
	return { model: "test-model", messages, tools }
}

function respond(messages: ChatMessage[], tools = TOOLS) {
	return mockResponse(request(messages, tools), () => "call_1")
}

function completion(result: string) {
	return { toolCalls: [{ name: "attempt_completion", arguments: JSON.stringify({ result }), id: "call_1" }] }
}

describe("mockResponse", () => {
	it.each([
		['What is 1+1? Reply with only "2".', "2"],
		["What is 1+1? Reply with only 2.", "2"],
		['For this follow-up, reply with only "ALPHA".', "ALPHA"],
		['Resume marker token: T-1. Reply with exactly "ack-T-1".', "ack-T-1"],
		["Respond with exactly IMAGE-QUEUED when this message is processed.", "IMAGE-QUEUED"],
		["Hello", "OK"],
	])("completes %j with %j", (prompt, expected) => {
		expect(respond([{ role: "user", content: prompt }])).toEqual(completion(expected))
	})

	it("reads the prompt from text parts", () => {
		const content = [
			{ type: "text", text: '<user_message>\nReply with only "6".\n</user_message>' },
			{ type: "image_url", image_url: { url: "data:image/png;base64,AA==" } },
		] as unknown as ChatMessage["content"]

		expect(respond([{ role: "user", content }])).toEqual(completion("6"))
	})

	it("runs the requested command for a long-running prompt", () => {
		const prompt =
			'Run exactly this command and do not summarize until it finishes: sleep 12 && echo "done". After it finishes, reply with exactly "done".'

		expect(respond([{ role: "user", content: prompt }])).toEqual({
			toolCalls: [
				{
					name: "execute_command",
					arguments: JSON.stringify({ command: 'sleep 12 && echo "done"' }),
					id: "call_1",
				},
			],
		})
	})

	it("completes a command result with the reply of the latest user prompt", () => {
		const prompt =
			'Run exactly this command and do not summarize until it finishes: sleep 6 && echo "done". After it finishes, reply with exactly "done".'

		expect(
			respond([
				{ role: "user", content: prompt },
				{ role: "assistant", content: null },
				{ role: "tool", content: "Exit code: 0\nOutput:\ndone", tool_call_id: "call_0" },
			]),
		).toEqual(completion("done"))
	})

	it("returns text for a request without tools", () => {
		expect(respond([{ role: "user", content: 'Reply with only "2".' }], [])).toEqual({
			content: "Integration test task",
		})
	})
})
