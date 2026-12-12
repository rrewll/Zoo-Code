import type { HostStorage } from "@roo-code/providers/host"
import type { Ignore } from "ignore"
import type { RooIgnoreController } from "@roo-code/agent/core/ignore/RooIgnoreController"
import type { CacheManager } from "../cache-manager"
import type { IEmbedder, IFileWatcher, IVectorStore } from "./index"

export interface FileWatcherFactoryOptions {
	workspacePath: string
	context: HostStorage
	embedder: IEmbedder
	vectorStore: IVectorStore
	cacheManager: CacheManager
	ignoreInstance: Ignore
	rooIgnoreController?: RooIgnoreController
}

export interface IFileWatcherFactory {
	create(options: FileWatcherFactoryOptions): IFileWatcher
}
