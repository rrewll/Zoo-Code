import * as vscode from "vscode"
import { Package } from "@roo-code/providers/shared/package"
import {
	selectWorkspaceCommandListLayer,
	type CommandListInspection,
	type CommandListConfigKey,
} from "@roo-code/agent/core/auto-approval/commandScope"

/**
 * The configuration for every command-list read and write. It is scoped to
 * `folderResource` when given, else to the first workspace folder. Read and
 * write share this scoped path, because a `ConfigurationTarget.WorkspaceFolder`
 * update is legal only on a resource-scoped configuration.
 */
export function commandListConfiguration(folderResource?: vscode.Uri): vscode.WorkspaceConfiguration {
	return vscode.workspace.getConfiguration(
		Package.name,
		folderResource ?? vscode.workspace.workspaceFolders?.[0]?.uri,
	)
}

/**
 * Picks the configuration target that owns the current workspace layer for
 * `configKey`. It reads through the same scoped configuration as
 * `readCommandListScopes`, and takes the layer from
 * {@link selectWorkspaceCommandListLayer}, so the target is the layer a read
 * saw.
 *
 * - The folder layer gives `WorkspaceFolder`.
 * - Else the workspace layer gives `Workspace`.
 * - No layer gives `undefined`, so an empty workspace layer never appears in
 *   settings.json.
 *
 * @param configKey - The extension configuration key to inspect.
 * @param inspectionOverride - A caller snapshot. When present it alone picks
 * the target, so a save stays on one configuration state. Without it a failed
 * lookup means no workspace layer exists.
 * @returns The workspace-scoped target to write, or `undefined`.
 */
export function resolveWorkspaceWriteTarget(
	configKey: CommandListConfigKey,
	inspectionOverride?: CommandListInspection,
): vscode.ConfigurationTarget.WorkspaceFolder | vscode.ConfigurationTarget.Workspace | undefined {
	let inspected: CommandListInspection | undefined = inspectionOverride
	if (inspected === undefined) {
		// Same guard as `readCommandListScopes`: a failure means no workspace layer.
		try {
			inspected = commandListConfiguration().inspect<string[]>(configKey)
		} catch {
			inspected = undefined
		}
	}

	switch (selectWorkspaceCommandListLayer(inspected).layer) {
		case "workspaceFolder":
			return vscode.ConfigurationTarget.WorkspaceFolder
		case "workspace":
			return vscode.ConfigurationTarget.Workspace
		default:
			return undefined
	}
}
