import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"

import ts from "typescript"

import { compareWithBaseline, computeVscodeClosure } from "./lib/vscode-closure"

const compilerOptions: ts.CompilerOptions = {
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	allowJs: true,
}

const tempDirs: string[] = []

after(() => {
	for (const dir of tempDirs) {
		fs.rmSync(dir, { recursive: true, force: true })
	}
})

function createRepo(files: Record<string, string>): string {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "vscode-closure-"))
	tempDirs.push(root)

	for (const [relative, content] of Object.entries(files)) {
		const filePath = path.join(root, relative)
		fs.mkdirSync(path.dirname(filePath), { recursive: true })
		fs.writeFileSync(filePath, content)
	}

	return root
}

function closureOf(files: Record<string, string>, entries = ["entry.ts"]) {
	return computeVscodeClosure({ repoRoot: createRepo(files), entries, compilerOptions })
}

describe("computeVscodeClosure", () => {
	const importForms: Array<[string, string]> = [
		["a namespace import", `import * as vscode from "vscode"`],
		["a named import", `import { Uri } from "vscode"`],
		["a type-only import", `import type { ExtensionContext } from "vscode"`],
		["a re-export", `export { Uri } from "vscode"`],
		["a require call", `const vscode = require("vscode")`],
		["a dynamic import", `const load = () => import("vscode")`],
	]

	for (const [name, statement] of importForms) {
		it(`finds ${name} of vscode in a dependency`, () => {
			const closure = closureOf({
				"entry.ts": `import { dep } from "./dep"\nexport const value = dep`,
				"dep.ts": `${statement}\nexport const dep = 1`,
			})

			assert.deepEqual(closure.vscodeImporters, ["dep.ts"])
		})
	}

	const edgeForms: Array<[string, string]> = [
		["a static import", `import { dep } from "./dep"`],
		["a type-only import", `import type { Dep } from "./dep"`],
		["a re-export", `export * from "./dep"`],
		["a dynamic import", `const load = () => import("./dep")`],
	]

	for (const [name, statement] of edgeForms) {
		it(`follows ${name} edge`, () => {
			const closure = closureOf({
				"entry.ts": statement,
				"dep.ts": `import * as vscode from "vscode"\nexport type Dep = number\nexport const dep = 1`,
			})

			assert.deepEqual(closure.files, ["dep.ts", "entry.ts"])
			assert.deepEqual(closure.vscodeImporters, ["dep.ts"])
		})
	}

	it("returns no importers when the closure does not import vscode", () => {
		const closure = closureOf({
			"entry.ts": `import { dep } from "./lib/dep"`,
			"lib/dep.ts": `// This comment mentions import * as vscode from "vscode".\nexport const dep = 1`,
		})

		assert.deepEqual(closure.files, ["entry.ts", "lib/dep.ts"])
		assert.deepEqual(closure.vscodeImporters, [])
	})

	it("does not follow node_modules or declaration files", () => {
		const closure = closureOf({
			"entry.ts": `import { pkg } from "some-pkg"\nimport type { Decl } from "./types"`,
			"node_modules/some-pkg/package.json": `{ "name": "some-pkg", "main": "index.ts" }`,
			"node_modules/some-pkg/index.ts": `import * as vscode from "vscode"\nexport const pkg = 1`,
			"types.d.ts": `import type { Uri } from "vscode"\nexport type Decl = Uri`,
		})

		assert.deepEqual(closure.files, ["entry.ts"])
		assert.deepEqual(closure.vscodeImporters, [])
	})

	it("visits a shared dependency once and handles import cycles", () => {
		const closure = closureOf({
			"entry.ts": `import "./a"\nimport "./b"`,
			"a.ts": `import "./b"\nimport "./entry"`,
			"b.ts": `import "./a"\nimport type { Uri } from "vscode"`,
		})

		assert.deepEqual(closure.files, ["a.ts", "b.ts", "entry.ts"])
		assert.deepEqual(closure.vscodeImporters, ["b.ts"])
	})

	it("rejects an entry file that does not exist", () => {
		assert.throws(() => closureOf({ "entry.ts": "" }, ["missing.ts"]), /Entry file does not exist: missing\.ts/)
	})
})

describe("compareWithBaseline", () => {
	it("accepts a list that matches the baseline", () => {
		assert.deepEqual(compareWithBaseline(["a.ts", "b.ts"], ["b.ts", "a.ts"]), { added: [], removed: [] })
	})

	it("reports a new vscode importer as added", () => {
		assert.deepEqual(compareWithBaseline(["a.ts", "c.ts"], ["a.ts"]), { added: ["c.ts"], removed: [] })
	})

	it("reports a baseline file that no longer imports vscode as removed", () => {
		assert.deepEqual(compareWithBaseline(["a.ts"], ["a.ts", "b.ts"]), { added: [], removed: ["b.ts"] })
	})
})
