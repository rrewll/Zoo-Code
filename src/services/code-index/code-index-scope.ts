import type * as vscode from "vscode"
import type { HostStorage } from "@roo-code/providers/host"
import { CodeIndexManagerRegistry } from "./code-index-manager-registry"
import { CodeIndexStatusManager } from "./code-index-status-manager"

export class CodeIndexScope implements vscode.Disposable {
	private statusManager?: CodeIndexStatusManager
	private _isInitialized = false

	public constructor(private readonly context: HostStorage) {}

	public init(): void {
		if (this._isInitialized) {
			throw new Error("Code index scope is already initialized")
		}
		const manager = new CodeIndexStatusManager((workspacePath) =>
			CodeIndexManagerRegistry.getOrCreate(this.context, workspacePath),
		)
		manager.init()
		this.statusManager = manager
		this._isInitialized = true
	}

	public dispose(): void {
		const manager = this.statusManager
		this.statusManager = undefined
		this._isInitialized = false
		manager?.dispose()
	}
}
