import { existsSync } from "fs"
import { Terminal } from "../integrations/terminal/Terminal"
import { TerminalRegistry } from "../integrations/terminal/TerminalRegistry"
import { SHELL_PATHS } from "@roo-code/agent/utils/shell"
import type { TerminalFactory } from "@roo-code/agent/host/terminals"

export const vscodeTerminals: TerminalFactory = {
	integrated: true,
	isActiveShellCmdExe: () => Terminal.isActiveShellCmdExe(),
	getProfileShell: getShellFromVSCode,
	getOrCreateTerminal: (...args) => TerminalRegistry.getOrCreateTerminal(...args),
	show(terminal) {
		if (!(terminal instanceof Terminal)) return undefined
		terminal.terminal.show(true)
		return terminal.getCurrentWorkingDirectory()
	},
	getTerminals: (...args) => TerminalRegistry.getTerminals(...args),
	getBackgroundTerminals: (busy) => TerminalRegistry.getBackgroundTerminals(busy),
	isProcessHot: (id) => TerminalRegistry.isProcessHot(id),
	getUnretrievedOutput: (id) => TerminalRegistry.getUnretrievedOutput(id),
	compressTerminalOutput: (input) => Terminal.compressTerminalOutput(input),
	releaseTerminalsForTask: (taskId) => TerminalRegistry.releaseTerminalsForTask(taskId),
}

function preferredWindowsPowerShell(): string {
	return existsSync(SHELL_PATHS.POWERSHELL_7) ? SHELL_PATHS.POWERSHELL_7 : SHELL_PATHS.POWERSHELL_LEGACY
}

/**
 * Resolves the shell that VS Code's integrated terminal will use, matching the
 * priority order from Terminal constructor: Zoo profile override first, then
 * VS Code's configured default profile (trusted scopes only — workspace scope
 * excluded per APPLICATION scope restriction).
 *
 * Returns null when no profile is configured or the profile has no resolvable path.
 */
function getShellFromVSCode(): string | null {
	try {
		// Zoo profile override takes precedence — this is the same path
		// Terminal constructor uses to set shellPath on createTerminal().
		const profileShell = Terminal.getProfileShell()
		if (profileShell?.shellPath) {
			return profileShell.shellPath
		}

		const profileName = Terminal.getConfiguredDefaultProfileName()

		if (!profileName) {
			// No profile configured at user/default scope. On Windows, VS Code
			// auto-detects and prefers PowerShell 7 when installed. Mirror that so
			// the system prompt matches what VS Code will actually open. (issue #82)
			if (process.platform === "win32") {
				return preferredWindowsPowerShell()
			}
			return null
		}

		const profiles = Terminal.getConfiguredProfiles()
		const profile = profiles[profileName] as { path?: unknown; source?: unknown } | null | undefined

		if (!profile) {
			return null
		}

		const resolved = Terminal.resolveProfilePath(profile.path)
		if (resolved) {
			return resolved
		}

		// source-only PowerShell profiles (e.g. { source: "PowerShell" }) have no
		// path but we can still identify the shell type from the source field.
		if (typeof profile.source === "string" && profile.source.toLowerCase().includes("powershell")) {
			return preferredWindowsPowerShell()
		}

		// source-only WSL profiles
		if (typeof profile.source === "string" && profile.source.toLowerCase().includes("wsl")) {
			return SHELL_PATHS.WSL_BASH
		}

		return null
	} catch {
		return null
	}
}
