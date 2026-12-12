import type { Anthropic } from "@anthropic-ai/sdk"

import type {
	ExtensionState,
	HistoryItem,
	McpDynamicLoadSettings,
	PendingTaskAction,
	RooCodeSettings,
	TodoItem,
	TokenUsage,
	ToolUsage,
} from "@roo-code/types"

import type { AgentEventSink } from "@roo-code/host"

import type { HostStorage } from "@roo-code/providers/host"
import type { Mode } from "../../shared/modes"
import type { McpHub } from "../../services/mcp/McpHub"
import type { SkillsManager } from "../../services/skills/SkillsManager"
import type { TaskHistoryStore } from "../task-persistence/TaskHistoryStore"
import type { Task } from "./Task"

/** The settings and UI state that a task reads from its host. */
export type TaskHostState = Omit<
	ExtensionState,
	"clineMessages" | "renderContext" | "hasOpenedModeSelector" | "version" | "shouldShowAnnouncement"
> &
	McpDynamicLoadSettings

export interface TaskHostStateOptions {
	/** When false, the state does not include the task history. The default is true. */
	includeTaskHistory?: boolean
}

/**
 * The extension context values that a task uses. A `vscode.ExtensionContext`
 * has these members.
 */
export type TaskHostContext = HostStorage & {
	/** The VS Code `ExtensionMode` value, if the host has one. */
	readonly extensionMode?: number
}

/** The stored settings that a task reads directly, without the `getState()` defaults. */
export interface TaskHostSettings {
	getValue<K extends keyof RooCodeSettings>(key: K): RooCodeSettings[K]
	readonly globalStorageUri: { readonly fsPath: string }
}

export interface TaskWithHistory {
	historyItem: HistoryItem
	taskDirPath: string
	apiConversationHistoryFilePath: string
	uiMessagesFilePath: string
	apiConversationHistory: Anthropic.MessageParam[]
}

export interface DelegateToChildParams {
	parentTaskId: string
	message: string
	initialTodos: TodoItem[]
	mode: string
	pendingActionId?: string
}

export interface ReopenParentParams {
	parentTaskId: string
	childTaskId: string
	completionResultSummary: string
	pendingActionId?: string
}

/**
 * The host of a task. The task and its tools get settings, task history, mode
 * and profile changes, delegation, and UI updates only through this interface.
 * The task reports UI updates as agent events through `emitAgentEvent`.
 *
 * In the VS Code extension, `ClineProvider` implements it. CLI v2 gives its own
 * implementation. See docs/architecture/cli-v2-plan.md, Phase 2.
 */
export interface TaskHost extends AgentEventSink {
	readonly context: TaskHostContext
	readonly contextProxy: TaskHostSettings
	readonly cwd: string
	readonly taskHistoryStore: TaskHistoryStore

	// Settings
	getState(options?: TaskHostStateOptions): Promise<TaskHostState>
	log(message: string): void

	// Services
	getMcpHub(): McpHub | undefined
	/** Returns the MCP hub. Creates it and starts the MCP servers if necessary. */
	ensureMcpHub(): Promise<McpHub | undefined>
	getSkillsManager(): SkillsManager | undefined

	// Task history
	updateTaskHistory(item: HistoryItem, options?: { broadcast?: boolean }): Promise<HistoryItem[]>
	getTaskWithId(id: string): Promise<TaskWithHistory>
	setPendingTaskAction(taskId: string, pendingAction: PendingTaskAction): Promise<void>
	clearPendingTaskAction(taskId: string, actionId: string): Promise<boolean>

	// Mode and profile changes
	handleModeSwitch(newMode: Mode, targetTask?: Task | null): Promise<unknown>
	setMode(mode: string): Promise<void>
	setProviderProfile(name: string): Promise<void>

	// Delegation
	delegateParentAndOpenChild(params: DelegateToChildParams): Promise<Task>
	reopenParentFromDelegation(params: ReopenParentParams): Promise<boolean>
	emitDelegatedTaskCompleted(taskId: string, tokenUsage: TokenUsage, toolUsage: ToolUsage): void
	cancelTask(): Promise<void>

	/** Changes a local file path into a URI that the UI can show. */
	convertToWebviewUri(filePath: string): string
}
