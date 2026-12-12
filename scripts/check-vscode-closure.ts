// check-vscode-closure.ts
//
// Ratchet check for CLI v2 Phase 0 (docs/architecture/cli-v2-plan.md).
//
// The agent must stop depending on VS Code before CLI v2 can run it without the
// extension bundle. This script computes the import closure of the agent entry
// files and lists the files in it that import `vscode`. It compares the list with
// scripts/vscode-closure-baseline.json:
//
// - A file that is not in the baseline fails the check. Do not add new `vscode`
//   imports to the agent. Put VS Code code behind a host interface instead.
// - A baseline file that no longer imports `vscode` also fails the check. Run
//   `pnpm vscode-closure:update` to remove it, so the baseline only gets smaller.
//
// Usage:
//   pnpm vscode-closure:check            check against the baseline
//   pnpm vscode-closure:update           write the current list to the baseline
//   pnpm vscode-closure:check --list     also print every file that imports `vscode`

import { execFileSync } from "node:child_process"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { safeWriteJson } from "../packages/providers/utils/safeWriteJson"

import { compareWithBaseline, computeVscodeClosure, loadCompilerOptions } from "./lib/vscode-closure"

const require = createRequire(import.meta.url)
const REPO_ROOT = fileURLToPath(new URL("..", import.meta.url))
const BASELINE_PATH = path.join(REPO_ROOT, "scripts", "vscode-closure-baseline.json")
const TSCONFIG_PATH = path.join(REPO_ROOT, "packages", "agent", "tsconfig.json")

// The agent entry files. Later phases add entries as more code moves into packages.
const ENTRIES = ["packages/agent/core/task/Task.ts"]

interface Baseline {
	entries: string[]
	vscodeImporters: string[]
}

function readBaseline(): Baseline | undefined {
	if (!fs.existsSync(BASELINE_PATH)) {
		return undefined
	}

	const parsed: unknown = JSON.parse(fs.readFileSync(BASELINE_PATH, "utf8"))

	if (
		typeof parsed !== "object" ||
		parsed === null ||
		!Array.isArray((parsed as Baseline).entries) ||
		!Array.isArray((parsed as Baseline).vscodeImporters)
	) {
		throw new Error(`${BASELINE_PATH} must contain "entries" and "vscodeImporters" arrays`)
	}

	return parsed as Baseline
}

function printList(title: string, files: string[]): void {
	console.log(`${title} (${files.length}):`)

	for (const file of files) {
		console.log(`  ${file}`)
	}
}

async function main(): Promise<number> {
	const args = new Set(process.argv.slice(2))
	const update = args.has("--update")

	const closure = computeVscodeClosure({
		repoRoot: REPO_ROOT,
		entries: ENTRIES,
		compilerOptions: loadCompilerOptions(TSCONFIG_PATH),
	})

	console.log(`Entries: ${ENTRIES.join(", ")}`)
	console.log(`Closure: ${closure.files.length} files. Files that import vscode: ${closure.vscodeImporters.length}.`)

	if (args.has("--list")) {
		printList("Files that import vscode", closure.vscodeImporters)
	}

	if (update) {
		const baseline: Baseline = { entries: ENTRIES, vscodeImporters: closure.vscodeImporters }
		await safeWriteJson(BASELINE_PATH, baseline, { prettyPrint: true })
		// Format with the repository Prettier config so `pnpm format:check` accepts the file.
		// Prettier collapses short arrays, which JSON pretty-printing does not do.
		execFileSync(process.execPath, [require.resolve("prettier/bin/prettier.cjs"), "--write", BASELINE_PATH], {
			stdio: "ignore",
		})
		console.log(`Wrote ${path.relative(REPO_ROOT, BASELINE_PATH)}.`)
		return 0
	}

	const baseline = readBaseline()

	if (!baseline) {
		console.error(`Baseline not found. Run "pnpm vscode-closure:update" to create it.`)
		return 1
	}

	if (baseline.entries.join("\n") !== ENTRIES.join("\n")) {
		console.error(`The baseline entries do not match the script entries. Run "pnpm vscode-closure:update".`)
		return 1
	}

	const diff = compareWithBaseline(closure.vscodeImporters, baseline.vscodeImporters)

	if (diff.added.length > 0) {
		printList("New files in the agent closure that import vscode", diff.added)
		console.error(
			"Do not add vscode imports to the agent closure. Put VS Code code behind a host interface. " +
				"See docs/architecture/cli-v2-plan.md.",
		)
	}

	if (diff.removed.length > 0) {
		printList("Baseline files that no longer import vscode in the agent closure", diff.removed)
		console.error(`Good. Run "pnpm vscode-closure:update" to remove them from the baseline.`)
	}

	if (diff.added.length > 0 || diff.removed.length > 0) {
		return 1
	}

	console.log(`OK. The list matches the baseline (${baseline.vscodeImporters.length} files).`)
	return 0
}

main().then(
	(code) => {
		process.exitCode = code
	},
	(error: unknown) => {
		console.error(error)
		process.exitCode = 1
	},
)
