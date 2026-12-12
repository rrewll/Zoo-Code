import type { ExtensionMessage } from "@roo-code/types"

import type { ContextProxy } from "../../core/config/ContextProxy"
import type { CodeIndexManager } from "./manager"

/** The host members that a change of the workspace indexing setting uses. `ClineProvider` has them. */
export interface IndexingEnablementHost {
	readonly contextProxy: ContextProxy
	log(message: string): void
	postMessageToWebview(message: ExtensionMessage): Promise<void>
}

/** Coordinates workspace enablement without owning the underlying indexing services. */
export class WorkspaceIndexingEnablementManager {
	public constructor(
		private readonly manager: Pick<
			CodeIndexManager,
			| "setWorkspaceEnabled"
			| "isFeatureEnabled"
			| "isFeatureConfigured"
			| "initialize"
			| "startIndexing"
			| "stopIndexing"
			| "getCurrentStatus"
		>,
	) {}

	public async setEnabled(enabled: boolean, provider: IndexingEnablementHost): Promise<void> {
		await this.manager.setWorkspaceEnabled(enabled)
		if (enabled && this.manager.isFeatureEnabled && this.manager.isFeatureConfigured) {
			await this.manager.initialize(provider.contextProxy)
			void this.manager.startIndexing().catch((error) => provider.log(`Indexing error: ${error}`))
		} else if (!enabled) {
			this.manager.stopIndexing()
		}
		await provider.postMessageToWebview({
			type: "indexingStatusUpdate",
			values: this.manager.getCurrentStatus(),
		})
	}
}
