import React from "react"
import { ChevronRight, Database } from "lucide-react"

import { cn } from "@src/lib/utils"
import { useAppTranslation } from "@/i18n/TranslationContext"

import { PopoverTrigger, StandardTooltip, Button } from "@src/components/ui"

import { CodeIndexPopover } from "./CodeIndexPopover"
import { enabledChatControlClassName } from "./chatControlStyles"
import { useIndexingStatus } from "./hooks/useIndexingStatus"

interface IndexingStatusBadgeProps {
	className?: string
	/** "icon" renders the compact toolbar button; "row" renders a full-width menu row. */
	variant?: "icon" | "row"
}

export const IndexingStatusBadge: React.FC<IndexingStatusBadgeProps> = ({ className, variant = "icon" }) => {
	const { t } = useAppTranslation()
	const { indexingStatus, statusLabel, statusColorClass } = useIndexingStatus()

	if (variant === "row") {
		return (
			<CodeIndexPopover indexingStatus={indexingStatus}>
				<PopoverTrigger asChild>
					<button
						type="button"
						data-testid="indexing-status-row"
						aria-label={`${t("settings:codeIndex.title")}: ${statusLabel}`}
						className={cn(
							"flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-xs text-vscode-foreground cursor-pointer",
							"focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder",
							enabledChatControlClassName,
							className,
						)}>
						<Database className="size-4 shrink-0 text-vscode-descriptionForeground" />
						<span className="min-w-0 flex-1 truncate">{statusLabel}</span>
						<span className={cn("size-2 shrink-0 rounded-full", statusColorClass)} />
						<ChevronRight className="size-3.5 shrink-0 opacity-70" />
					</button>
				</PopoverTrigger>
			</CodeIndexPopover>
		)
	}

	return (
		<CodeIndexPopover indexingStatus={indexingStatus}>
			<StandardTooltip content={statusLabel}>
				<PopoverTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						aria-label={statusLabel}
						className={cn(
							"relative h-5 w-5 p-0",
							"text-vscode-foreground opacity-85",
							enabledChatControlClassName,
							"focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder",
							className,
						)}>
						<Database className="w-4 h-4" />
						<span
							className={cn(
								"absolute top-0 right-0 w-1.5 h-1.5 rounded-full transition-colors duration-200",
								statusColorClass,
							)}
						/>
					</Button>
				</PopoverTrigger>
			</StandardTooltip>
		</CodeIndexPopover>
	)
}
