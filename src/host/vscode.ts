import type * as vscode from "vscode"
import { DIFF_VIEW_URI_SCHEME } from "./diffScheme"
import { Package } from "@roo-code/providers/shared/package"

import type { FileWatcher, Host, WatchPattern, WorkspaceFolder } from "@roo-code/host"

export type VscodeApi = Pick<
	typeof vscode,
	| "TabInputText"
	| "commands"
	| "languages"
	| "DiagnosticSeverity"
	| "env"
	| "workspace"
	| "window"
	| "ProgressLocation"
	| "Uri"
	| "RelativePattern"
>

function toWorkspaceFolder(folder: vscode.WorkspaceFolder): WorkspaceFolder {
	return { path: folder.uri.fsPath, name: folder.name, index: folder.index }
}

function toOptionalWorkspaceFolder(folder: vscode.WorkspaceFolder | undefined): WorkspaceFolder | undefined {
	return folder && toWorkspaceFolder(folder)
}

/**
 * Creates the VS Code host. Each read goes to the VS Code API at call time, so
 * the values are always current.
 *
 * The caller gives the "vscode" module. Then this file does not import it at
 * run time, and tests can give the module mock of each test file.
 */
type UriListener = (uri: vscode.Uri | undefined) => unknown

/**
 * Changes a path listener into a VS Code Uri listener. VS Code always gives a
 * Uri. Some test doubles call the listener without one, so give an empty path then.
 */
function toUriListener(listener: (path: string) => unknown): UriListener {
	return (uri) => listener(uri?.fsPath ?? "")
}

function createFileWatcher(api: VscodeApi, pattern: WatchPattern): FileWatcher {
	const watcher = api.workspace.createFileSystemWatcher(
		typeof pattern === "string" ? pattern : new api.RelativePattern(pattern.base, pattern.pattern),
	)
	return {
		onDidCreate: (listener) => watcher.onDidCreate(toUriListener(listener)),
		onDidChange: (listener) => watcher.onDidChange(toUriListener(listener)),
		onDidDelete: (listener) => watcher.onDidDelete(toUriListener(listener)),
		dispose: () => watcher.dispose(),
	}
}

export function createVscodeHost(api: VscodeApi, globalStoragePath?: string): Host {
	function get<T>(section: string, key: string): T | undefined
	function get<T>(section: string, key: string, defaultValue: T): T
	function get<T>(section: string, key: string, ...defaultValue: [] | [T]): T | undefined {
		const configuration = api.workspace.getConfiguration(section)
		// Give the default value only when the caller gives one, so the call is the
		// same as a direct call to the VS Code API.
		return defaultValue.length === 1 ? configuration.get<T>(key, defaultValue[0]) : configuration.get<T>(key)
	}

	return {
		globalStoragePath,
		config: { get },
		commandLists: {
			get folders() {
				return api.workspace.workspaceFolders ?? []
			},
			get enabled() {
				return (
					api.workspace
						.getConfiguration(Package.name, api.workspace.workspaceFolders?.[0]?.uri)
						.get<boolean>("workspaceCommandListsEnabled") === true
				)
			},
			inspect(key, folder) {
				const folders = api.workspace.workspaceFolders
				const resource = folder
					? folders?.find((candidate) => candidate.uri === folder)?.uri
					: folders?.[0]?.uri
				if (folder && !resource) throw new Error("The command workspace folder is no longer open")
				return api.workspace.getConfiguration(Package.name, resource).inspect<string[]>(key)
			},
		},
		diagnostics: {
			async problems(cwd, enabled, limit) {
				const { diagnosticsToProblemsString } = await import("../integrations/diagnostics")
				return diagnosticsToProblemsString(
					api.languages.getDiagnostics(),
					[api.DiagnosticSeverity.Error, api.DiagnosticSeverity.Warning],
					cwd,
					enabled,
					limit,
				)
			},
			trackNewErrors() {
				const before = api.languages.getDiagnostics()
				return async (cwd, enabled, limit) => {
					const after = api.languages.getDiagnostics()
					const { diagnosticsToProblemsString, getNewDiagnostics } =
						await import("../integrations/diagnostics")
					return diagnosticsToProblemsString(
						getNewDiagnostics(before, after),
						[api.DiagnosticSeverity.Error],
						cwd,
						enabled,
						limit,
					)
				}
			},
		},
		urls: {
			authCallbackUrl: (authority) => `${api.env.uriScheme}://${authority}/auth-callback`,
			openExternal: (url) => api.env.openExternal(api.Uri.parse(url)),
		},
		environment: {
			get appName() {
				return api.env.appName
			},
			get isCliRuntime() {
				return process.env.ROO_CLI_RUNTIME === "1"
			},
			get appRoot() {
				return api.env.appRoot
			},
			get language() {
				return api.env.language
			},
		},
		notifier: {
			showInformationMessage: (message, ...items) => api.window.showInformationMessage(message, ...items),
			showWarningMessage: (message, ...items) => api.window.showWarningMessage(message, ...items),
			showErrorMessage: (message, ...items) => api.window.showErrorMessage(message, ...items),
			withProgress: (options, task) =>
				api.window.withProgress({ location: api.ProgressLocation.Notification, ...options }, task),
		},
		workspace: {
			async showChanges(title, changes) {
				await api.commands.executeCommand(
					"vscode.changes",
					title,
					changes.map((change) => [
						api.Uri.file(change.paths.absolute),
						api.Uri.parse(`${DIFF_VIEW_URI_SCHEME}:${change.paths.relative}`).with({
							query: Buffer.from(change.content.before ?? "").toString("base64"),
						}),
						api.Uri.parse(`${DIFF_VIEW_URI_SCHEME}:${change.paths.relative}`).with({
							query: Buffer.from(change.content.after ?? "").toString("base64"),
						}),
					]),
				)
			},
			get visibleFiles() {
				return (
					api.window.visibleTextEditors?.map((editor) => editor.document?.uri?.fsPath).filter(Boolean) ?? []
				)
			},
			get openTabs() {
				return api.window.tabGroups.all
					.flatMap((group) => group.tabs)
					.flatMap((tab) => (tab.input instanceof api.TabInputText ? [tab.input.uri.fsPath] : []))
					.filter(Boolean)
			},
			getLatestTerminalOutput: () => getLatestTerminalOutput(api),
			get folders() {
				return api.workspace.workspaceFolders?.map(toWorkspaceFolder)
			},
			getFolder: (path) => toOptionalWorkspaceFolder(api.workspace.getWorkspaceFolder(api.Uri.file(path))),
			getActiveFolder: () => {
				const uri = api.window.activeTextEditor?.document.uri
				return uri ? toOptionalWorkspaceFolder(api.workspace.getWorkspaceFolder(uri)) : undefined
			},
			asRelativePath: (path, includeWorkspaceFolder) =>
				api.workspace.asRelativePath(path, includeWorkspaceFolder),
			onDidChangeFolders: (listener) => api.workspace.onDidChangeWorkspaceFolders(listener),
		},
		fileWatchers: {
			createFileWatcher: (pattern) => createFileWatcher(api, pattern),
		},
	}
}

/**
 * Gets the contents of the active terminal
 * @returns The terminal contents as a string
 */
async function getLatestTerminalOutput(vscode: VscodeApi): Promise<string> {
	// Store original clipboard content to restore later
	const originalClipboard = await vscode.env.clipboard.readText()

	try {
		// Select terminal content
		await vscode.commands.executeCommand("workbench.action.terminal.selectAll")

		// Copy selection to clipboard
		await vscode.commands.executeCommand("workbench.action.terminal.copySelection")

		// Clear the selection
		await vscode.commands.executeCommand("workbench.action.terminal.clearSelection")

		// Get terminal contents from clipboard
		let terminalContents = (await vscode.env.clipboard.readText()).trim()

		// Check if there's actually a terminal open
		if (terminalContents === originalClipboard) {
			return ""
		}

		// Clean up command separation
		const lines = terminalContents.split("\n")
		const lastLine = lines.pop()?.trim()

		if (lastLine) {
			let i = lines.length - 1

			while (i >= 0 && !lines[i].trim().startsWith(lastLine)) {
				i--
			}

			terminalContents = lines.slice(Math.max(i, 0)).join("\n")
		}

		return terminalContents
	} finally {
		// Restore original clipboard content
		await vscode.env.clipboard.writeText(originalClipboard)
	}
}
