import { useCallback, useState } from "react"
import type { HistoryItem } from "@roo-code/types"

import { useAppTranslation } from "@/i18n/TranslationContext"
import { cn } from "@/lib/utils"
import { vscode } from "@/utils/vscode"

import { getTaskDisplayTitle } from "./types"

type TaskTitleEditorProps = {
	item: Pick<HistoryItem, "id" | "task" | "title" | "autoTitle">
	onDone: () => void
	className?: string
}

// Titles are a single line: line breaks and repeated whitespace collapse to one space.
const normalizeTitle = (text: string) => text.replace(/\s+/g, " ").trim()

/**
 * Inline editor for renaming a history item. Enter saves, Escape or blur cancels.
 * Saving a blank value, or the original prompt, clears the custom title.
 *
 * It is a single-line input, so a long title scrolls inside the field instead of growing the row.
 */
export const TaskTitleEditor = ({ item, onDone, className }: TaskTitleEditorProps) => {
	const { t } = useAppTranslation()
	const [value, setValue] = useState(() => normalizeTitle(getTaskDisplayTitle(item)))

	const save = useCallback(() => {
		const normalized = normalizeTitle(value)
		// The original prompt and the generated title are the fallbacks shown when no custom title is set,
		// so saving either one unchanged must not turn it into a manual title.
		const isFallback =
			normalized === normalizeTitle(item.task) ||
			(item.autoTitle !== undefined && normalized === normalizeTitle(item.autoTitle))
		const nextTitle = normalized && !isFallback ? normalized : undefined

		if (nextTitle !== item.title) {
			vscode.postMessage({ type: "renameTaskWithId", taskId: item.id, text: nextTitle ?? "" })
		}

		onDone()
	}, [value, item, onDone])

	// Let keydown keep bubbling: VS Code's webview host listens on `window` to run
	// clipboard and undo shortcuts, so stopping propagation breaks paste (Cmd/Ctrl+V).
	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent<HTMLInputElement>) => {
			if (e.key === "Enter") {
				// IME users press Enter to confirm a conversion candidate, not to save.
				if (e.nativeEvent.isComposing || e.keyCode === 229) {
					return
				}
				e.preventDefault()
				save()
			} else if (e.key === "Escape") {
				e.preventDefault()
				onDone()
			}
		},
		[save, onDone],
	)

	return (
		<input
			type="text"
			data-testid="task-title-input"
			aria-label={t("history:renameTask")}
			placeholder={normalizeTitle(item.task)}
			value={value}
			autoFocus
			onFocus={(e) => e.currentTarget.select()}
			onChange={(e) => setValue(e.target.value)}
			onKeyDown={handleKeyDown}
			onBlur={onDone}
			onClick={(e) => e.stopPropagation()}
			className={cn(
				"w-full min-w-0 flex-1 rounded-md border px-2 py-1 text-base select-text",
				"border-[var(--vscode-input-border,var(--vscode-input-background))] bg-vscode-input-background text-vscode-input-foreground",
				"focus:outline-0 focus-visible:border-vscode-focusBorder",
				className,
			)}
		/>
	)
}
