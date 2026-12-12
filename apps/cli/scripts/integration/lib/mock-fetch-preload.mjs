// Preload for the CLI v1 integration cases in mock mode (node --import).
//
// CLI v1 has no flag for the OpenRouter base URL, so this preload sends OpenRouter API
// requests to the mock server instead. It changes only requests to the OpenRouter API
// origin. It does not change CLI v1 code. The runner sets ROO_INTEGRATION_MOCK_URL.

const mockUrl = process.env.ROO_INTEGRATION_MOCK_URL
const OPENROUTER_API = "https://openrouter.ai/api/v1"

if (mockUrl && typeof globalThis.fetch === "function") {
	const originalFetch = globalThis.fetch
	const mockApi = `${mockUrl.replace(/\/$/, "")}/v1`

	globalThis.fetch = (input, init) => {
		const url = input instanceof Request ? input.url : String(input)

		if (!url.startsWith(OPENROUTER_API)) {
			return originalFetch(input, init)
		}

		const target = mockApi + url.slice(OPENROUTER_API.length)
		return originalFetch(input instanceof Request ? new Request(target, input) : target, init)
	}
}
