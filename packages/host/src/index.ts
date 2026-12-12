/**
 * Host interfaces for the Zoo Code agent.
 *
 * The agent code gets host services only through these interfaces. The VS Code
 * extension and the CLI supply the implementations. This package contains only
 * types. It must not import "vscode" or any Node API.
 */

export type { AgentEvent, AgentEventSink, AgentEventType } from "./events.js"

/**
 * Reads user settings.
 *
 * The semantics are the same as `vscode.workspace.getConfiguration(section).get(key)`.
 * When the setting has no value, `get` returns the default value, or `undefined`
 * when the caller gives no default value.
 */
export interface ConfigReader {
	get<T>(section: string, key: string): T | undefined
	get<T>(section: string, key: string, defaultValue: T): T
}

/**
 * Values that come from the host application.
 */
export interface HostEnvironment {
	readonly appName: string
	readonly isCliRuntime: boolean
	/**
	 * The root folder of the host application. The ripgrep lookup searches the
	 * node_modules folders below it. In VS Code, this is `vscode.env.appRoot`.
	 */
	readonly appRoot: string
	/** The UI language of the host, for example "en" or "pt-BR". In VS Code, this is `vscode.env.language`. */
	readonly language: string
}

/** A resource that the caller must release. */
export interface Disposable {
	dispose(): void
}

/** Tells a long operation that the user cancelled it. */
export interface CancellationSignal {
	readonly isCancellationRequested: boolean
	onCancellationRequested(listener: () => void): Disposable
}

/** Reports the progress of a long operation to the user. */
export interface Progress {
	report(value: { message?: string; increment?: number }): void
}

export interface ProgressOptions {
	title?: string
	/** When true, the user can cancel the operation. */
	cancellable?: boolean
}

/**
 * Shows messages to the user.
 *
 * The message functions have the same semantics as the VS Code functions with
 * the same names. Each item is a button label. The result is the label of the
 * button that the user selected, or `undefined` when the user closed the
 * message. The caller does not have to wait for the result.
 */
export interface Notifier {
	showInformationMessage(message: string, ...items: string[]): PromiseLike<string | undefined>
	showWarningMessage(message: string, ...items: string[]): PromiseLike<string | undefined>
	showErrorMessage(message: string, ...items: string[]): PromiseLike<string | undefined>
	/** Runs a long operation and shows its progress to the user. */
	withProgress<R>(
		options: ProgressOptions,
		task: (progress: Progress, cancellation: CancellationSignal) => PromiseLike<R>,
	): PromiseLike<R>
}

/** A folder that is open in the workspace. */
export interface WorkspaceFolder {
	/** The absolute file system path of the folder. */
	readonly path: string
	readonly name: string
	/** The position of the folder in the workspace folder list. */
	readonly index: number
}

/**
 * Gives the workspace folders.
 *
 * The semantics are the same as the VS Code workspace functions.
 */
export interface WorkspaceAccess {
	showChanges?(
		title: string,
		changes: readonly {
			paths: { absolute: string; relative: string }
			content: { before?: string | null; after?: string | null }
		}[],
	): Promise<void>
	readonly visibleFiles: readonly string[]
	readonly openTabs: readonly string[]
	getLatestTerminalOutput(): Promise<string>
	/** The open workspace folders. `undefined` when no workspace is open. */
	readonly folders: readonly WorkspaceFolder[] | undefined
	/** Returns the workspace folder that contains the path, or `undefined`. */
	getFolder(path: string): WorkspaceFolder | undefined
	/**
	 * Returns the workspace folder that contains the file in the active editor.
	 * Returns `undefined` when there is no active editor, or the file is not in
	 * a workspace folder. A host without an editor always returns `undefined`.
	 */
	getActiveFolder(): WorkspaceFolder | undefined
	/**
	 * Returns the path relative to its workspace folder. When the path is not
	 * in a workspace folder, returns the path without changes. When
	 * `includeWorkspaceFolder` is true and the workspace has more than one
	 * folder, the result starts with the folder name.
	 */
	asRelativePath(path: string, includeWorkspaceFolder?: boolean): string
	/** Calls the listener when the workspace folders change. */
	onDidChangeFolders(listener: () => unknown): Disposable
}

/** A glob pattern that is relative to a base folder. */
export interface RelativeWatchPattern {
	/** The absolute path of the base folder. */
	readonly base: string
	/** The glob pattern, relative to `base`. */
	readonly pattern: string
}

/**
 * The files to watch: a glob pattern, or a glob pattern relative to a base
 * folder. The semantics are the same as the VS Code `GlobPattern`.
 */
export type WatchPattern = string | RelativeWatchPattern

/**
 * Tells listeners about changes to the watched files. Each listener gets the
 * absolute path of the file. Dispose the watcher to stop watching.
 */
export interface FileWatcher extends Disposable {
	onDidCreate(listener: (path: string) => unknown): Disposable
	onDidChange(listener: (path: string) => unknown): Disposable
	onDidDelete(listener: (path: string) => unknown): Disposable
}

/** Makes file watchers. */
export interface FileWatcherFactory {
	createFileWatcher(pattern: WatchPattern): FileWatcher
}

/**
 * Stores values by key. The values must be JSON values.
 * The semantics are the same as the VS Code `Memento`.
 */
export interface StateStore {
	keys(): readonly string[]
	get<T>(key: string): T | undefined
	get<T>(key: string, defaultValue: T): T
	/** Stores the value. A value of `undefined` removes the key. */
	update(key: string, value: unknown): PromiseLike<void>
}

/**
 * Stores secrets, such as API keys and tokens, in a protected store.
 * The semantics are the same as the VS Code `SecretStorage`.
 */
export interface SecretStore {
	get(key: string): PromiseLike<string | undefined>
	store(key: string, value: string): PromiseLike<void>
	delete(key: string): PromiseLike<void>
	/** Calls the listener when a secret changes, also from another window or process. */
	onDidChange(listener: (event: { readonly key: string }) => unknown): Disposable
}

/**
 * The storage that the agent uses. A `vscode.ExtensionContext` has these
 * members, so the extension gives its context without an adapter.
 */
export interface HostStorage {
	/** Values for all workspaces. */
	readonly globalState: StateStore
	/** Values for the current workspace. */
	readonly workspaceState: StateStore
	readonly secrets: SecretStore
	/** The folder for global data files. It has the same shape as a VS Code `Uri`, but only `fsPath` is necessary. */
	readonly globalStorageUri: { readonly fsPath: string }
}

export type ReadProblems = (cwd: string, enabled?: boolean, limit?: number) => Promise<string>

export interface DiagnosticsProvider {
	readonly problems: ReadProblems
	/** Capture the current diagnostics and return a reader for errors added since this call. */
	trackNewErrors(): ReadProblems
}

/**
 * All the host services that the agent uses.
 */
export interface UrlOpener {
	authCallbackUrl(authority: string): string
	openExternal(url: string): PromiseLike<boolean>
}

export interface Host {
	readonly commandLists?: {
		readonly folders: readonly { uri: { readonly fsPath: string } }[]
		readonly enabled: boolean
		inspect(
			key: "allowedCommands" | "deniedCommands",
			folder?: { readonly fsPath: string },
		):
			| {
					defaultValue?: string[]
					globalValue?: string[] | null
					workspaceValue?: string[]
					workspaceFolderValue?: string[] | null
			  }
			| undefined
	}
	readonly globalStoragePath?: string
	readonly diagnostics: DiagnosticsProvider
	readonly urls: UrlOpener
	readonly config: ConfigReader
	readonly environment: HostEnvironment
	readonly notifier: Notifier
	readonly workspace: WorkspaceAccess
	readonly fileWatchers: FileWatcherFactory
}
