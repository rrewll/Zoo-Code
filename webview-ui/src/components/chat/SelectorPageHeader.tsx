import React from "react"

import { cn } from "@/lib/utils"
import { useAppTranslation } from "@/i18n/TranslationContext"

import { IconButton } from "./IconButton"

interface SelectorPageHeaderProps {
	title: string
	onBack?: () => void
	actions?: React.ReactNode
	className?: string
	showBorder?: boolean
}

/** Header used by the single-popup selector pages, with an optional back button. */
export const SelectorPageHeader: React.FC<SelectorPageHeaderProps> = ({
	title,
	onBack,
	actions,
	className,
	showBorder = true,
}) => {
	const { t } = useAppTranslation()

	return (
		<div
			className={cn(
				"flex shrink-0 items-center gap-1 px-1.5 pt-1.5",
				showBorder ? "border-b border-vscode-dropdown-border pb-1.5" : "pb-0.5",
				className,
			)}>
			{onBack && (
				<IconButton
					iconClass="codicon-arrow-left"
					title={t("common:ui.back")}
					data-testid="selector-page-back"
					onClick={onBack}
				/>
			)}
			<h4 className="m-0 min-w-0 flex-1 truncate font-medium text-sm text-vscode-foreground">{title}</h4>
			{actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
		</div>
	)
}
