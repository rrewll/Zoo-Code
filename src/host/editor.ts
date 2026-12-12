import * as fs from "fs/promises"
import * as path from "path"
import type { ClineSayTool } from "@roo-code/types"
import type { Task } from "../core/task/Task"
import { createDirectoriesForFile } from "@roo-code/providers/utils/fs"
import { getReadablePath } from "../utils/path"

interface SaveResult {
	newProblemsMessage?: string
	userEdits?: string
	finalContent?: string
}

export interface EditorBridge {
	editType?: "create" | "modify"
	isEditing: boolean
	originalContent?: string
	open(relPath: string): Promise<void>
	update(content: string, isFinal: boolean): Promise<void>
	scrollToFirstDiff(): void
	saveChanges(diagnosticsEnabled?: boolean, writeDelayMs?: number): Promise<SaveResult>
	saveDirectly(
		relPath: string,
		content: string,
		openFile?: boolean,
		diagnosticsEnabled?: boolean,
		writeDelayMs?: number,
	): Promise<SaveResult>
	pushToolWriteResult(task: Task, cwd: string, isNewFile: boolean): Promise<string>
	reset(): Promise<void>
	revertChanges(): Promise<void>
}

export abstract class EditorWriteResult {
	protected relPath?: string
	newProblemsMessage?: string
	userEdits?: string

	/**
	 * Formats a standardized response for file write operations
	 *
	 * @param task Task instance to get protocol info
	 * @param cwd Current working directory for path resolution
	 * @param isNewFile Whether this is a new file or an existing file being modified
	 * @returns Formatted message (JSON)
	 */
	async pushToolWriteResult(task: Task, cwd: string, isNewFile: boolean): Promise<string> {
		if (!this.relPath) {
			throw new Error("No file path available for the write result")
		}

		// Only send user_feedback_diff if userEdits exists
		if (this.userEdits) {
			// Create say object for UI feedback
			const say: ClineSayTool = {
				tool: isNewFile ? "newFileCreated" : "editedExistingFile",
				path: getReadablePath(cwd, this.relPath),
				diff: this.userEdits,
			}

			// Send the user feedback
			await task.say("user_feedback_diff", JSON.stringify(say))
		}

		// Build notices array
		const notices = [
			"You do not need to re-read the file, as you have seen all changes",
			"Proceed with the task using these changes as the new baseline.",
			...(this.userEdits
				? [
						"If the user's edits have addressed part of the task or changed the requirements, adjust your approach accordingly.",
					]
				: []),
		]

		const result: {
			path: string
			operation: "created" | "modified"
			notice: string
			user_edits?: string
			problems?: string
		} = {
			path: this.relPath,
			operation: isNewFile ? "created" : "modified",
			notice: notices.join(" "),
		}

		if (this.userEdits) {
			result.user_edits = this.userEdits
		}

		if (this.newProblemsMessage) {
			result.problems = this.newProblemsMessage
		}

		return JSON.stringify(result)
	}
}

// Preview changes in memory until the tool receives approval.
export class DirectEditor extends EditorWriteResult implements EditorBridge {
	editType?: "create" | "modify"
	isEditing = false
	originalContent?: string
	private pending?: string

	constructor(private readonly cwd: string) {
		super()
	}

	async open(relPath: string) {
		this.originalContent =
			this.editType === "modify" ? await fs.readFile(path.resolve(this.cwd, relPath), "utf8") : ""
		this.relPath = relPath
		this.pending = undefined
		this.isEditing = true
	}

	async update(content: string) {
		this.pending = content
	}
	scrollToFirstDiff() {}

	async saveChanges() {
		if (!this.relPath || this.pending === undefined) throw new Error("No pending edit to save")
		return this.saveDirectly(this.relPath, this.pending)
	}

	async saveDirectly(relPath: string, content: string) {
		const absolutePath = path.resolve(this.cwd, relPath)
		await createDirectoriesForFile(absolutePath)
		await fs.writeFile(absolutePath, content, "utf8")
		this.relPath = relPath
		this.pending = undefined
		return { finalContent: content, userEdits: undefined, newProblemsMessage: undefined }
	}

	async reset() {
		this.relPath = this.originalContent = this.pending = this.editType = undefined
		this.isEditing = false
	}

	revertChanges() {
		return this.reset()
	}
}

type EditorFactory = (cwd: string, task: Task) => EditorBridge
let factory: EditorFactory = (cwd) => new DirectEditor(cwd)
export function setEditorFactory(value: EditorFactory) {
	factory = value
}
export function createEditor(cwd: string, task: Task) {
	return factory(cwd, task)
}
