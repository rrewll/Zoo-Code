import * as fs from "fs/promises"
import * as os from "os"
import * as path from "path"

import { DirectEditor } from "@roo-code/agent/host/editor"
import { ExecaTerminalFactory } from "@roo-code/agent/host/terminals"

describe("headless editing", () => {
	let cwd: string
	beforeEach(async () => {
		cwd = await fs.mkdtemp(path.join(os.tmpdir(), "zoo-editor-"))
	})
	afterEach(async () => {
		await fs.rm(cwd, { recursive: true, force: true })
	})

	it("does not write previews and discards a rejected change", async () => {
		const editor = new DirectEditor(cwd)
		const file = path.join(cwd, "test")
		await fs.writeFile(file, "before")
		editor.editType = "modify"
		await editor.open("test")
		expect(editor.originalContent).toBe("before")
		await editor.update("after")
		expect(await fs.readFile(file, "utf8")).toBe("before")
		await editor.revertChanges()
		await expect(editor.saveChanges()).rejects.toThrow("No pending edit")
		expect(await fs.readFile(file, "utf8")).toBe("before")
	})

	it("saves an approved empty file and supports direct writes", async () => {
		const editor = new DirectEditor(cwd)
		await editor.open("dir/file")
		await editor.update("")
		await expect(editor.saveChanges()).resolves.toMatchObject({ finalContent: "" })
		expect(await fs.readFile(path.join(cwd, "dir/file"), "utf8")).toBe("")
		await editor.saveDirectly("dir/file", "updated")
		expect(await fs.readFile(path.join(cwd, "dir/file"), "utf8")).toBe("updated")
	})
})

it("reuses idle terminals only within the task and releases active commands", async () => {
	const factory = new ExecaTerminalFactory("/bin/bash")
	const terminal = await factory.getOrCreateTerminal("/tmp", "a")
	expect(await factory.getOrCreateTerminal("/tmp", "a")).toBe(terminal)
	const other = await factory.getOrCreateTerminal("/tmp", "b")
	expect(other).not.toBe(terminal)
	terminal.busy = true
	const { ExecaTerminalProcess } = await import("@roo-code/agent/integrations/terminal/ExecaTerminalProcess")
	terminal.process = new ExecaTerminalProcess(terminal)
	const abort = vi.spyOn(terminal.process, "abort").mockImplementation(() => {})
	expect(await factory.getOrCreateTerminal("/tmp", "a")).not.toBe(terminal)
	factory.releaseTerminalsForTask("a")
	expect(abort).toHaveBeenCalledOnce()
	expect(factory.getTerminals(true, "a")).toEqual([])
	expect(factory.getTerminals(false, "a")).toEqual([])
	expect(factory.getTerminals(false, "b")).toEqual([other])
})
