import * as path from "path"
import { noDiagnostics } from "@roo-code/providers/host"

import type {
	CancellationSignal,
	ConfigReader,
	FileWatcher,
	Host,
	Notifier,
	WatchPattern,
	WorkspaceAccess,
	WorkspaceFolder,
} from "@roo-code/providers/host"

export interface TestHostOptions {
	/** Setting values by section, then by key. A missing key returns the default value. */
	config?: Record<string, Record<string, unknown>>
	appRoot?: string
	language?: string
	/** The button label that each message returns. The default is `undefined`. */
	messageResponse?: string
	/** Absolute paths of the workspace folders. Leave it out for no open workspace. */
	workspaceFolders?: string[]
	/** The path of the workspace folder of the active editor. */
	activeFolderPath?: string
}

export interface TestMessage {
	level: "information" | "warning" | "error"
	message: string
	items: string[]
}

export type FileEvent = "create" | "change" | "delete"

export interface TestFileWatcher extends FileWatcher {
	readonly pattern: WatchPattern
	readonly disposed: boolean
	/** Calls the listeners of the event with the path. */
	fire(event: FileEvent, path: string): Promise<void>
}

export interface TestHost extends Host {
	/** The file watchers that the host made, in order. */
	readonly watchers: TestFileWatcher[]
	/** The messages that the notifier showed, in order. */
	readonly messages: TestMessage[]
	/** Replaces the workspace folders and calls the onDidChangeFolders listeners. */
	setWorkspaceFolders(paths: string[] | undefined): void
}

/**
 * Creates a host for tests. Give it to setHost() from "src/host".
 * It returns a new object each time.
 */
export function createTestHost({
	config = {},
	appRoot = "/test/app-root",
	language = "en",
	messageResponse,
	workspaceFolders,
	activeFolderPath,
}: TestHostOptions = {}): TestHost {
	function get<T>(section: string, key: string): T | undefined
	function get<T>(section: string, key: string, defaultValue: T): T
	function get<T>(section: string, key: string, ...defaultValue: [] | [T]): T | undefined {
		const values = config[section] ?? {}
		// Test values have no static type. The test that sets a value also chooses T.
		return key in values ? (values[key] as T) : defaultValue[0]
	}

	const messages: TestMessage[] = []
	const show =
		(level: TestMessage["level"]) =>
		(message: string, ...items: string[]): Promise<string | undefined> => {
			messages.push({ level, message, items })
			return Promise.resolve(messageResponse)
		}

	const neverCancelled: CancellationSignal = {
		isCancellationRequested: false,
		onCancellationRequested: () => ({ dispose: () => {} }),
	}

	const notifier: Notifier = {
		showInformationMessage: show("information"),
		showWarningMessage: show("warning"),
		showErrorMessage: show("error"),
		withProgress: (_options, task) => task({ report: () => {} }, neverCancelled),
	}

	const toFolders = (paths: string[] | undefined): WorkspaceFolder[] | undefined =>
		paths?.map((folderPath, index) => ({ path: folderPath, name: path.basename(folderPath), index }))
	let folders = toFolders(workspaceFolders)
	const folderListeners = new Set<() => unknown>()
	const getFolder = (filePath: string) =>
		folders?.find(
			(folder) =>
				filePath === folder.path ||
				// Accept both separators, so tests can use POSIX paths on Windows.
				filePath.startsWith(folder.path + "/") ||
				filePath.startsWith(folder.path + "\\"),
		)

	const workspace: WorkspaceAccess = {
		visibleFiles: [],
		openTabs: [],
		getLatestTerminalOutput: async () => "",
		get folders() {
			return folders
		},
		getFolder,
		getActiveFolder: () => (activeFolderPath === undefined ? undefined : getFolder(activeFolderPath)),
		asRelativePath: (filePath, includeWorkspaceFolder) => {
			const folder = getFolder(filePath)
			if (!folder) {
				return filePath
			}
			const relative = path.relative(folder.path, filePath).split(path.sep).join("/")
			return includeWorkspaceFolder && folders && folders.length > 1 ? `${folder.name}/${relative}` : relative
		},
		onDidChangeFolders: (listener) => {
			folderListeners.add(listener)
			return { dispose: () => folderListeners.delete(listener) }
		},
	}

	const setWorkspaceFolders = (paths: string[] | undefined) => {
		folders = toFolders(paths)
		folderListeners.forEach((listener) => void listener())
	}

	const watchers: TestFileWatcher[] = []
	const createFileWatcher = (pattern: WatchPattern): TestFileWatcher => {
		const listeners: Record<FileEvent, Set<(path: string) => unknown>> = {
			create: new Set(),
			change: new Set(),
			delete: new Set(),
		}
		const subscribe = (event: FileEvent) => (listener: (path: string) => unknown) => {
			listeners[event].add(listener)
			return { dispose: () => void listeners[event].delete(listener) }
		}
		let disposed = false
		const watcher: TestFileWatcher = {
			pattern,
			get disposed() {
				return disposed
			},
			onDidCreate: subscribe("create"),
			onDidChange: subscribe("change"),
			onDidDelete: subscribe("delete"),
			dispose: () => {
				disposed = true
			},
			fire: async (event, filePath) => {
				if (disposed) {
					return
				}
				await Promise.all([...listeners[event]].map((listener) => listener(filePath)))
			},
		}
		watchers.push(watcher)
		return watcher
	}

	const reader: ConfigReader = { get }
	return {
		config: reader,
		environment: { appRoot, language, appName: "Test", isCliRuntime: false },
		diagnostics: noDiagnostics,
		urls: { authCallbackUrl: () => "http://127.0.0.1/callback", openExternal: async () => false },
		notifier,
		workspace,
		fileWatchers: { createFileWatcher },
		messages,
		watchers,
		setWorkspaceFolders,
	}
}
