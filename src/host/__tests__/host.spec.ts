import type * as vscode from "vscode"

import type { HostStorage } from "@roo-code/host"

import { createTestHost } from "../../test-utils/host"
import { clearHost, combineDisposables, getHost, setHost } from "@roo-code/providers/host"
import { createVscodeHost, type VscodeApi } from "../vscode"

describe("createTestHost", () => {
	it.each([
		{ name: "a set value", key: "a", expected: 1 },
		{ name: "the default value for a missing key", key: "missing", expected: 7 },
	])("returns $name", ({ key, expected }) => {
		const host = createTestHost({ config: { s: { a: 1 } } })
		expect(host.config.get("s", key, 7)).toBe(expected)
	})
})

describe("createTestHost notifier", () => {
	it("records the messages and returns the configured response", async () => {
		const host = createTestHost({ messageResponse: "OK" })

		await expect(host.notifier.showErrorMessage("failed", "OK")).resolves.toBe("OK")
		await host.notifier.showInformationMessage("done")

		expect(host.messages).toEqual([
			{ level: "error", message: "failed", items: ["OK"] },
			{ level: "information", message: "done", items: [] },
		])
	})

	it("runs a progress task with a signal that is not cancelled", async () => {
		const host = createTestHost()
		const result = await host.notifier.withProgress({ title: "t" }, (_progress, cancellation) =>
			Promise.resolve(cancellation.isCancellationRequested),
		)
		expect(result).toBe(false)
	})
})

describe("createTestHost workspace", () => {
	it("has no folders by default", () => {
		const host = createTestHost()
		expect(host.workspace.folders).toBeUndefined()
		expect(host.workspace.getActiveFolder()).toBeUndefined()
	})

	it.each([
		{ name: "inside a folder, one folder", folders: ["/ws/a"], include: true, expected: "src/x.ts" },
		{ name: "inside a folder, two folders", folders: ["/ws/a", "/ws/b"], include: true, expected: "a/src/x.ts" },
		{ name: "without the folder name", folders: ["/ws/a", "/ws/b"], include: false, expected: "src/x.ts" },
		{ name: "outside all folders", folders: ["/ws/b"], include: true, expected: "/ws/a/src/x.ts" },
	])("makes a relative path $name", ({ folders, include, expected }) => {
		const host = createTestHost({ workspaceFolders: folders })
		expect(host.workspace.asRelativePath("/ws/a/src/x.ts", include)).toBe(expected)
	})

	it("finds the active folder and tells listeners about folder changes", () => {
		const host = createTestHost({ workspaceFolders: ["/ws/a"], activeFolderPath: "/ws/a" })
		const listener = vi.fn()
		const subscription = host.workspace.onDidChangeFolders(listener)

		expect(host.workspace.getActiveFolder()?.name).toBe("a")
		host.setWorkspaceFolders(["/ws/b"])
		expect(listener).toHaveBeenCalledTimes(1)
		expect(host.workspace.folders).toEqual([{ path: "/ws/b", name: "b", index: 0 }])

		subscription.dispose()
		host.setWorkspaceFolders(undefined)
		expect(listener).toHaveBeenCalledTimes(1)
	})
})

describe("createTestHost fileWatchers", () => {
	it("records watchers and fires events until disposed", async () => {
		const host = createTestHost()
		const watcher = host.fileWatchers.createFileWatcher({ base: "/ws", pattern: "*.json" })
		const changed = vi.fn()
		const created = vi.fn()
		watcher.onDidChange(changed)
		const createSubscription = watcher.onDidCreate(created)

		expect(host.watchers.map((item) => item.pattern)).toEqual([{ base: "/ws", pattern: "*.json" }])
		await host.watchers[0]?.fire("change", "/ws/a.json")
		createSubscription.dispose()
		await host.watchers[0]?.fire("create", "/ws/b.json")
		watcher.dispose()
		await host.watchers[0]?.fire("change", "/ws/c.json")

		expect(changed.mock.calls).toEqual([["/ws/a.json"]])
		expect(created).not.toHaveBeenCalled()
		expect(host.watchers[0]?.disposed).toBe(true)
	})
})

describe("combineDisposables", () => {
	it("disposes each item in order", () => {
		const order: string[] = []
		combineDisposables({ dispose: () => void order.push("a") }, { dispose: () => void order.push("b") }).dispose()
		expect(order).toEqual(["a", "b"])
	})
})

describe("host registry", () => {
	afterEach(() => clearHost())

	it("throws when no host is set", () => {
		clearHost()
		expect(() => getHost()).toThrow("The host is not set")
	})

	it("returns the host that was set last", () => {
		const first = createTestHost({ appRoot: "/first" })
		const second = createTestHost({ appRoot: "/second" })
		setHost(first)
		setHost(second)
		expect(getHost()).toBe(second)
	})
})

describe("createVscodeHost", () => {
	function makeApi(values: Record<string, unknown>, appRoot = "/app") {
		const get = vi.fn((key: string, defaultValue?: unknown) => (key in values ? values[key] : defaultValue))
		const getConfiguration = vi.fn(() => ({ get }))
		const env = { appRoot, language: "de" }
		const window = {
			showInformationMessage: vi.fn(() => Promise.resolve("info-choice")),
			showWarningMessage: vi.fn(() => Promise.resolve(undefined)),
			showErrorMessage: vi.fn(() => Promise.resolve("error-choice")),
			withProgress: vi.fn((_options: unknown, task: (progress: unknown, token: unknown) => unknown) =>
				Promise.resolve(task("progress", "token")),
			),
			activeTextEditor: undefined as { document: { uri: { fsPath: string } } } | undefined,
		}
		const watcherListeners: Record<string, (uri?: { fsPath: string }) => unknown> = {}
		const subscribe = (event: string) =>
			vi.fn((listener: (uri?: { fsPath: string }) => unknown) => {
				watcherListeners[event] = listener
				return { dispose: vi.fn() }
			})
		const vscodeWatcher = {
			onDidCreate: subscribe("create"),
			onDidChange: subscribe("change"),
			onDidDelete: subscribe("delete"),
			dispose: vi.fn(),
		}
		const folderA = { uri: { fsPath: "/ws/a" }, name: "a", index: 0 }
		const folderB = { uri: { fsPath: "/ws/b" }, name: "b", index: 1 }
		const workspace = {
			getConfiguration,
			workspaceFolders: [folderA, folderB] as (typeof folderA)[] | undefined,
			getWorkspaceFolder: vi.fn((uri: { fsPath: string }) =>
				[folderA, folderB].find((folder) => uri.fsPath.startsWith(folder.uri.fsPath)),
			),
			asRelativePath: vi.fn(() => "relative"),
			onDidChangeWorkspaceFolders: vi.fn(() => ({ dispose: vi.fn() })),
			createFileSystemWatcher: vi.fn((_pattern: unknown) => vscodeWatcher),
		}
		// The host uses only these members of the VS Code API. The double has only these members.
		const api = {
			workspace,
			env,
			window,
			ProgressLocation: { Notification: 15 },
			Uri: { file: (fsPath: string) => ({ fsPath }) },
			RelativePattern: class {
				constructor(
					public base: string,
					public pattern: string,
				) {}
			},
		} as unknown as VscodeApi
		return { api, env, window, workspace, vscodeWatcher, watcherListeners, get, getConfiguration }
	}

	it("reads a setting from the given section", () => {
		const { api, get, getConfiguration } = makeApi({ commandExecutionTimeout: 30 })
		const host = createVscodeHost(api)

		expect(host.config.get("zoo-cline", "commandExecutionTimeout", 0)).toBe(30)
		expect(getConfiguration).toHaveBeenCalledWith("zoo-cline")
		expect(get).toHaveBeenCalledWith("commandExecutionTimeout", 0)
	})

	it.each([
		{ name: "with a default value", args: ["missing", 5] as const, expected: 5, call: ["missing", 5] },
		{ name: "without a default value", args: ["missing"] as const, expected: undefined, call: ["missing"] },
	])("passes the arguments unchanged $name", ({ args, expected, call }) => {
		const { api, get } = makeApi({})
		const host = createVscodeHost(api)

		const value = args.length === 2 ? host.config.get("s", args[0], args[1]) : host.config.get("s", args[0])

		expect(value).toBe(expected)
		expect(get).toHaveBeenCalledWith(...call)
	})

	it("reads appRoot at access time", () => {
		const { api, env } = makeApi({}, "/first")
		const host = createVscodeHost(api)
		expect(host.environment.appRoot).toBe("/first")

		env.appRoot = "/second"
		expect(host.environment.appRoot).toBe("/second")
	})

	it.each([
		{ method: "showInformationMessage", expected: "info-choice" },
		{ method: "showWarningMessage", expected: undefined },
		{ method: "showErrorMessage", expected: "error-choice" },
	] as const)("passes $method arguments to VS Code and returns its result", async ({ method, expected }) => {
		const { api, window } = makeApi({})
		const host = createVscodeHost(api)

		await expect(host.notifier[method]("message", "Yes", "No")).resolves.toBe(expected)
		expect(window[method]).toHaveBeenCalledWith("message", "Yes", "No")
	})

	it("shows progress as a VS Code notification", async () => {
		const { api, window } = makeApi({})
		const host = createVscodeHost(api)
		const task = vi.fn(() => Promise.resolve(42))

		await expect(host.notifier.withProgress({ title: "Working", cancellable: true }, task)).resolves.toBe(42)
		expect(window.withProgress).toHaveBeenCalledWith({ location: 15, title: "Working", cancellable: true }, task)
		expect(task).toHaveBeenCalledWith("progress", "token")
	})

	it("reads language from VS Code", () => {
		const { api, env } = makeApi({})
		const host = createVscodeHost(api)
		expect(host.environment.language).toBe("de")
		env.language = "fr"
		expect(host.environment.language).toBe("fr")
	})

	it("accepts a VS Code extension context as HostStorage", () => {
		expectTypeOf<vscode.ExtensionContext>().toExtend<HostStorage>()
	})

	describe("workspace", () => {
		it("converts the VS Code folders at access time", () => {
			const { api, workspace } = makeApi({})
			const host = createVscodeHost(api)

			expect(host.workspace.folders).toEqual([
				{ path: "/ws/a", name: "a", index: 0 },
				{ path: "/ws/b", name: "b", index: 1 },
			])
			workspace.workspaceFolders = undefined
			expect(host.workspace.folders).toBeUndefined()
		})

		it.each([
			{ name: "a path in a folder", filePath: "/ws/b/src/x.ts", expected: "/ws/b" },
			{ name: "a path outside all folders", filePath: "/other/x.ts", expected: undefined },
		])("finds the folder of $name", ({ filePath, expected }) => {
			const { api, workspace } = makeApi({})
			const host = createVscodeHost(api)

			expect(host.workspace.getFolder(filePath)?.path).toBe(expected)
			expect(workspace.getWorkspaceFolder).toHaveBeenCalledWith({ fsPath: filePath })
		})

		it.each([
			{ name: "no active editor", editorPath: undefined, expected: undefined },
			{ name: "an active editor in a folder", editorPath: "/ws/b/x.ts", expected: "/ws/b" },
			{ name: "an active editor outside all folders", editorPath: "/other/x.ts", expected: undefined },
		])("returns the active folder for $name", ({ editorPath, expected }) => {
			const { api, window } = makeApi({})
			window.activeTextEditor =
				editorPath === undefined ? undefined : { document: { uri: { fsPath: editorPath } } }
			const host = createVscodeHost(api)

			expect(host.workspace.getActiveFolder()?.path).toBe(expected)
		})

		it("passes asRelativePath and onDidChangeFolders to VS Code", () => {
			const { api, workspace } = makeApi({})
			const host = createVscodeHost(api)
			const listener = vi.fn()

			expect(host.workspace.asRelativePath("/ws/a/x.ts", false)).toBe("relative")
			expect(workspace.asRelativePath).toHaveBeenCalledWith("/ws/a/x.ts", false)
			host.workspace.onDidChangeFolders(listener)
			expect(workspace.onDidChangeWorkspaceFolders).toHaveBeenCalledWith(listener)
		})
	})

	describe("fileWatchers", () => {
		it.each([
			{ name: "a glob string", pattern: "/settings/modes.yaml", expected: "/settings/modes.yaml" },
			{
				name: "a relative pattern",
				pattern: { base: "/ws/a", pattern: ".rooignore" },
				expected: { base: "/ws/a", pattern: ".rooignore" },
			},
		])("watches $name", ({ pattern, expected }) => {
			const { api, workspace } = makeApi({})
			createVscodeHost(api).fileWatchers.createFileWatcher(pattern)

			const [given] = workspace.createFileSystemWatcher.mock.calls[0] ?? []
			expect(given).toEqual(expected)
		})

		it.each(["create", "change", "delete"] as const)("gives the file path to %s listeners", (event) => {
			const { api, watcherListeners } = makeApi({})
			const watcher = createVscodeHost(api).fileWatchers.createFileWatcher("**")
			const listener = vi.fn()
			const subscribe = {
				create: watcher.onDidCreate,
				change: watcher.onDidChange,
				delete: watcher.onDidDelete,
			}[event]

			subscribe(listener)
			watcherListeners[event]?.({ fsPath: "/ws/a/x.ts" })
			watcherListeners[event]?.()

			expect(listener.mock.calls).toEqual([["/ws/a/x.ts"], [""]])
		})

		it("disposes the VS Code watcher", () => {
			const { api, vscodeWatcher } = makeApi({})
			createVscodeHost(api).fileWatchers.createFileWatcher("**").dispose()
			expect(vscodeWatcher.dispose).toHaveBeenCalledTimes(1)
		})
	})
})
