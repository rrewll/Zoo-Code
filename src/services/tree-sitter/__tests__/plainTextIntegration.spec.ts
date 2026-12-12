// Mocks must come first, before imports

vi.mock("fs/promises", () => ({
	readFile: vi.fn(),
}))

vi.mock("@roo-code/providers/utils/fs", () => ({
	fileExistsAtPath: vi.fn().mockResolvedValue(true),
}))

vi.mock("@roo-code/agent/services/tree-sitter/languageParser", () => ({
	loadRequiredLanguageParsers: vi.fn(),
}))

import * as fs from "fs/promises"
import { loadRequiredLanguageParsers } from "@roo-code/agent/services/tree-sitter/languageParser"
import { parseSourceCodeDefinitionsForFile } from "@roo-code/agent/services/tree-sitter"

describe("Non-structural Extension Integration Tests", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it.each(["manual.txt", "legacy.vb"])(
		"returns undefined for %s without loading a tree-sitter parser",
		async (filePath) => {
			const result = await parseSourceCodeDefinitionsForFile(filePath)

			expect(result).toBeUndefined()
		},
	)

	afterEach(() => {
		expect(loadRequiredLanguageParsers).not.toHaveBeenCalled()
		expect(fs.readFile).not.toHaveBeenCalled()
	})
})
