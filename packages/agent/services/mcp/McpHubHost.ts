import type { ExtensionMessage } from "@roo-code/types"

/**
 * The host of the MCP hub. The hub gets the workspace, its storage folders, the
 * MCP setting, and the UI through this interface only.
 *
 * In the VS Code extension, `ClineProvider` implements it.
 */
export interface McpHubHost {
	/** The working directory. The project MCP file is below it. */
	readonly cwd: string
	/**
	 * The host application package. The hub sends its version to MCP servers.
	 * A `vscode.ExtensionContext` has this shape.
	 */
	readonly context: { readonly extension?: { readonly packageJSON?: { readonly version?: string } } }
	/** Returns the folder for MCP server installations. Creates it if necessary. */
	ensureMcpServersDirectoryExists(): Promise<string>
	/** Returns the settings folder. Creates it if necessary. */
	ensureSettingsDirectoryExists(): Promise<string>
	getState(): Promise<{ readonly mcpEnabled?: boolean }>
	/** Sends the MCP server list and other MCP updates to the UI. */
	postMessageToWebview(message: ExtensionMessage): Promise<void>
}
