import * as path from "path"
import * as vscode from "vscode"
import { unescapeSpaces } from "@roo-code/agent/shared/context-mentions"
import { openFile } from "../../integrations/misc/open-file"

export async function openMention(cwd: string, mention?: string): Promise<void> {
	if (!mention) {
		return
	}

	if (mention.startsWith("/")) {
		// Slice off the leading slash and unescape any spaces in the path
		const relPath = unescapeSpaces(mention.slice(1))
		const absPath = path.resolve(cwd, relPath)
		if (mention.endsWith("/")) {
			await vscode.commands.executeCommand("revealInExplorer", vscode.Uri.file(absPath))
		} else {
			await openFile(absPath)
		}
	} else if (mention === "problems") {
		await vscode.commands.executeCommand("workbench.actions.view.problems")
	} else if (mention === "terminal") {
		await vscode.commands.executeCommand("workbench.action.terminal.focus")
	} else if (mention.startsWith("http")) {
		await vscode.env.openExternal(vscode.Uri.parse(mention))
	}
}
