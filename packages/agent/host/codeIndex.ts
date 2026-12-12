import type { HostStorage } from "@roo-code/host"
import type { VectorStoreSearchResult } from "../services/code-index/interfaces/vector-store"

export interface CodeIndex {
	readonly isConfigurationLoaded: boolean
	readonly isFeatureEnabled: boolean
	readonly isFeatureConfigured: boolean
	readonly isInitialized: boolean
	searchIndex(query: string, directoryPrefix?: string): Promise<VectorStoreSearchResult[]>
}

interface CodeIndexProvider {
	getOrCreate(context: HostStorage, workspacePath?: string): CodeIndex | undefined
}

// The search tool stays disabled until the host supplies an index.
export let codeIndexProvider: CodeIndexProvider = { getOrCreate: () => undefined }

export function setCodeIndexProvider(provider: CodeIndexProvider) {
	codeIndexProvider = provider
}
