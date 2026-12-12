import { providerIdentifiers } from "@roo-code/types"

import { providerRegistry } from "../api/providerRegistry"
import { GitHubCopilotHandler } from "../api/providers/github-copilot"
import { VsCodeLmHandler } from "../api/providers/vscode-lm"

export function registerVscodeProviders(): void {
	providerRegistry.register(providerIdentifiers.vscodeLm, VsCodeLmHandler)
	providerRegistry.register(providerIdentifiers.githubCopilot, GitHubCopilotHandler)
}
