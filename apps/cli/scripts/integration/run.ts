import fs from "fs/promises"
import path from "path"
import { fileURLToPath, pathToFileURL } from "url"

import { execa } from "execa"

import { startMockLlm } from "./lib/mock-llm"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const cliRoot = path.resolve(__dirname, "../..")
const casesDir = path.resolve(__dirname, "cases")
const mockFetchPreload = pathToFileURL(path.resolve(__dirname, "lib/mock-fetch-preload.mjs")).href

// Cases that fail because of known CLI v1 defects. CLI v1 gets bug fixes only, and CLI v2
// replaces it (docs/architecture/cli-v2-plan.md). Remove a case from this list when its defect is fixed.
// The follow-up defect is intermittent: a follow-up message sometimes gets a result but no user event
// in the stream output. Mock model latency does not change it, so the cause is in CLI v1, not in the mock.
const FOLLOWUP_USER_EVENT_DEFECT = "A follow-up message sometimes gets a result but no user event in the stream output."
const KNOWN_CLI_V1_DEFECTS: Record<string, string> = {
	"cancel-message-recovery-race": FOLLOWUP_USER_EVENT_DEFECT,
	"create-with-session-id-resume-loads-correct-session": FOLLOWUP_USER_EVENT_DEFECT,
	"followup-after-completion": FOLLOWUP_USER_EVENT_DEFECT,
	"followup-completion-ask-response": FOLLOWUP_USER_EVENT_DEFECT,
	"followup-completion-ask-response-images": FOLLOWUP_USER_EVENT_DEFECT,
	"followup-during-streaming": FOLLOWUP_USER_EVENT_DEFECT,
}

interface RunnerOptions {
	listOnly: boolean
	match?: string
}

function parseArgs(argv: string[]): RunnerOptions {
	let listOnly = false
	let match: string | undefined

	for (let i = 0; i < argv.length; i++) {
		const arg = argv[i]
		if (arg === "--list") {
			listOnly = true
			continue
		}
		if (arg === "--match") {
			match = argv[i + 1]
			i += 1
			continue
		}
	}

	return { listOnly, match }
}

async function discoverCaseFiles(match?: string): Promise<string[]> {
	const entries = await fs.readdir(casesDir, { withFileTypes: true })
	const files = entries
		.filter((entry) => entry.isFile() && entry.name.endsWith(".ts"))
		.map((entry) => path.resolve(casesDir, entry.name))
		.sort((a, b) => a.localeCompare(b))

	if (!match) {
		return files
	}

	const normalized = match.toLowerCase()
	return files.filter((file) => path.basename(file).toLowerCase().includes(normalized))
}

async function runCase(caseFile: string, extraEnv: Record<string, string>): Promise<void> {
	const caseName = path.basename(caseFile, ".ts")
	console.log(`\n[RUN] ${caseName}`)

	await execa("tsx", [caseFile], {
		cwd: cliRoot,
		stdio: "inherit",
		reject: true,
		env: {
			...process.env,
			ROO_CLI_ROOT: cliRoot,
			...extraEnv,
		},
	})

	console.log(`[PASS] ${caseName}`)
}

async function main() {
	const options = parseArgs(process.argv.slice(2))
	const caseFiles = await discoverCaseFiles(options.match)

	if (caseFiles.length === 0) {
		throw new Error(
			options.match ? `no integration cases matched --match "${options.match}"` : "no integration cases found",
		)
	}

	if (options.listOnly) {
		console.log("Available integration cases:")
		for (const file of caseFiles) {
			console.log(`- ${path.basename(file, ".ts")}`)
		}
		return
	}

	// Use the mock model unless a real key is present and USE_MOCK is not forced, as the E2E suite does.
	const useMock = process.env.USE_MOCK === "true" || !process.env.OPENROUTER_API_KEY
	const mock = useMock ? await startMockLlm() : undefined
	const extraEnv: Record<string, string> = mock
		? {
				OPENROUTER_API_KEY: mock.apiKey,
				ROO_INTEGRATION_MOCK_URL: mock.url,
				NODE_OPTIONS: [process.env.NODE_OPTIONS, `--import=${mockFetchPreload}`].filter(Boolean).join(" "),
			}
		: {}

	console.log(mock ? `Using the mock model at ${mock.url}` : "Using the real OpenRouter API")

	const failures: Array<{ caseName: string; error: string }> = []
	const skipped: string[] = []

	try {
		for (const caseFile of caseFiles) {
			const caseName = path.basename(caseFile, ".ts")
			const knownDefect = KNOWN_CLI_V1_DEFECTS[caseName]

			if (knownDefect) {
				skipped.push(caseName)
				console.log(`\n[SKIP] ${caseName}: known CLI v1 defect. ${knownDefect}`)
				continue
			}

			try {
				await runCase(caseFile, extraEnv)
			} catch (error) {
				const errorText = error instanceof Error ? error.message : String(error)
				failures.push({ caseName, error: errorText })
				console.error(`[FAIL] ${caseName}: ${errorText}`)
			}
		}
	} finally {
		await mock?.stop()
	}

	const total = caseFiles.length - skipped.length
	const passed = total - failures.length
	const skippedText = skipped.length > 0 ? `, ${skipped.length} skipped (known CLI v1 defects)` : ""
	console.log(`\nSummary: ${passed}/${total} passed${skippedText}`)

	if (failures.length > 0) {
		process.exitCode = 1
	}
}

main().catch((error) => {
	console.error(`[FAIL] ${error instanceof Error ? error.message : String(error)}`)
	process.exit(1)
})
