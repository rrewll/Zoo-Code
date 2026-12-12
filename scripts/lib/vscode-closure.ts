// vscode-closure.ts
//
// Computes the import closure of agent entry files and finds the files in it
// that import the `vscode` module. CLI v2 needs an agent that does not depend
// on VS Code (docs/architecture/cli-v2-plan.md, Phase 0). This closure shows
// how far the agent is from that goal.
//
// The walk uses the TypeScript module resolver, not a bundler. A bundler drops
// `import type` edges, but a type-only `vscode` import still blocks moving a
// file into a package that does not depend on VS Code.

import fs from "node:fs"
import path from "node:path"

import ts from "typescript"

const SOURCE_EXTENSIONS = [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"]

export interface VscodeClosure {
	/** Repository-relative paths of every source file in the closure, sorted. */
	files: string[]
	/** Repository-relative paths of the closure files that import `vscode`, sorted. */
	vscodeImporters: string[]
}

export interface BaselineDiff {
	/** Files that import `vscode` now but are not in the baseline. */
	added: string[]
	/** Baseline files that no longer import `vscode` or left the closure. */
	removed: string[]
}

export function loadCompilerOptions(tsconfigPath: string): ts.CompilerOptions {
	const parsed = ts.getParsedCommandLineOfConfigFile(
		tsconfigPath,
		{},
		{
			...ts.sys,
			onUnRecoverableConfigFileDiagnostic: (diagnostic) => {
				throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
			},
		},
	)

	if (!parsed) {
		throw new Error(`Cannot read ${tsconfigPath}`)
	}

	return parsed.options
}

function toRepoPath(repoRoot: string, filePath: string): string {
	return path.relative(repoRoot, filePath).split(path.sep).join("/")
}

function isFollowedSource(repoRoot: string, filePath: string): boolean {
	const relative = path.relative(repoRoot, filePath)

	if (relative.startsWith("..") || path.isAbsolute(relative)) {
		return false
	}

	if (relative.split(path.sep).includes("node_modules") || filePath.endsWith(".d.ts")) {
		return false
	}

	return SOURCE_EXTENSIONS.includes(path.extname(filePath))
}

/**
 * Walks the imports of `entries` and returns the closure and its `vscode` importers.
 *
 * The walk follows static imports, type-only imports, re-exports, `require()`,
 * and dynamic `import()` with a literal specifier. It follows only source files
 * inside `repoRoot`. It does not follow files under `node_modules` or `.d.ts` files.
 * Workspace packages resolve through their symlinks to real paths in the repository,
 * so the walk follows them.
 */
export function computeVscodeClosure(options: {
	repoRoot: string
	entries: string[]
	compilerOptions: ts.CompilerOptions
}): VscodeClosure {
	// The resolver returns real paths. Use the real root too, so a symlink in the root path
	// (for example /var -> /private/var on macOS) does not put every file outside the root.
	const repoRoot = fs.realpathSync(path.resolve(options.repoRoot))
	const host: ts.ModuleResolutionHost = ts.sys
	const cache = ts.createModuleResolutionCache(repoRoot, (fileName) => fileName, options.compilerOptions)

	const visited = new Set<string>()
	const importers = new Set<string>()
	const queue = options.entries.map((entry) => path.resolve(repoRoot, entry))

	for (const entry of queue) {
		if (!fs.existsSync(entry)) {
			throw new Error(`Entry file does not exist: ${toRepoPath(repoRoot, entry)}`)
		}
	}

	for (let filePath = queue.pop(); filePath !== undefined; filePath = queue.pop()) {
		if (visited.has(filePath)) {
			continue
		}

		visited.add(filePath)

		const source = fs.readFileSync(filePath, "utf8")
		const { importedFiles } = ts.preProcessFile(source, true, true)

		for (const imported of importedFiles) {
			if (imported.fileName === "vscode") {
				importers.add(filePath)
				continue
			}

			const resolved = ts.resolveModuleName(
				imported.fileName,
				filePath,
				options.compilerOptions,
				host,
				cache,
			).resolvedModule

			if (resolved && isFollowedSource(repoRoot, resolved.resolvedFileName)) {
				queue.push(path.resolve(resolved.resolvedFileName))
			}
		}
	}

	const sorted = (paths: Iterable<string>) => [...paths].map((p) => toRepoPath(repoRoot, p)).sort()

	return { files: sorted(visited), vscodeImporters: sorted(importers) }
}

export function compareWithBaseline(current: string[], baseline: string[]): BaselineDiff {
	const currentSet = new Set(current)
	const baselineSet = new Set(baseline)

	return {
		added: current.filter((file) => !baselineSet.has(file)).sort(),
		removed: baseline.filter((file) => !currentSet.has(file)).sort(),
	}
}
