import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react"
import { ArrowLeft, ExternalLink, History, MoreHorizontal, Pencil, Settings, Store } from "lucide-react"

import { StandardTooltip } from "@src/components/ui"
import { useAppTranslation } from "@src/i18n/TranslationContext"
import { vscode } from "@src/utils/vscode"
import { cn } from "@src/lib/utils"

import { ZooCodeAuthBadge } from "../chat/ZooCodeAuthBadge"

export interface TitleWidgetAction {
	/** Stable key used to keep the measured inline width across renders. */
	key: string
	/** Icon shown in the overflow menu item, and on the inline button when `render` is omitted. */
	icon: React.ComponentType<{ className?: string }>
	/** Text shown in the overflow menu item and used as the inline control label. */
	label: string
	/** Tooltip for the inline control. Defaults to `label`. */
	tooltip?: string
	onClick: () => void
	active?: boolean
	disabled?: boolean
	/** Test id applied to the inline control or its overflow menu item. */
	testId?: string
	/** Custom inline control. When omitted, a compact icon button is rendered. */
	render?: React.ReactNode
}

export interface TitleWidgetProps {
	/** Page title. A string or a custom node (for example a task title). */
	title?: React.ReactNode
	/** Overrides the title typography. Defaults to the large page title size. */
	titleClassName?: string
	showBack?: boolean
	onBack?: () => void
	/** Accessible label for the back button. Defaults to "Back". */
	backLabel?: string
	/** Controls that stay inline in the title row (for example a search input). */
	actions?: React.ReactNode
	/** Icon actions that move into the "..." menu when the row is too narrow. */
	overflowActions?: TitleWidgetAction[]
	/** When true, the shared navigation buttons start inside the "..." menu. */
	compact?: boolean
	/** Whether the bottom border is visible. Defaults to true. */
	showBorder?: boolean
	className?: string
	testId?: string
}

const ICON_BUTTON_WIDTH = 24
const MORE_BUTTON_WIDTH = 24
const AVATAR_WIDTH = 24
const ITEM_GAP = 2
const ROW_GAP = 8
const SAFETY_MARGIN = 4
const MAX_TITLE_RESERVE = 96

const iconButtonClass = cn(
	"inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-none bg-transparent p-1",
	"text-vscode-foreground opacity-85 transition-opacity duration-150",
	"hover:opacity-100 hover:bg-vscode-toolbar-hoverBackground",
	"focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder",
)

const menuItemClass = cn(
	"flex w-full cursor-pointer items-center gap-2 border-none bg-transparent px-3.5 py-2 text-left text-[13px]",
	"text-[var(--vscode-menu-foreground)] hover:bg-[var(--vscode-menu-selectionBackground)]",
	"focus:outline-none focus-visible:bg-[var(--vscode-menu-selectionBackground)]",
	"disabled:cursor-default disabled:opacity-50 disabled:hover:bg-transparent",
)

interface TitleIconButtonProps {
	icon: React.ComponentType<{ className?: string }>
	title: string
	onClick: () => void
	testId?: string
	disabled?: boolean
	active?: boolean
}

function TitleIconButton({ icon: Icon, title, onClick, testId, disabled, active }: TitleIconButtonProps) {
	return (
		<StandardTooltip content={title}>
			<button
				type="button"
				aria-label={title}
				data-testid={testId}
				onClick={onClick}
				disabled={disabled}
				className={cn(
					iconButtonClass,
					active && "bg-vscode-toolbar-hoverBackground opacity-100",
					disabled && "cursor-default opacity-40 hover:bg-transparent",
				)}>
				<Icon className="size-3.5" />
			</button>
		</StandardTooltip>
	)
}

interface TitleMenuItemProps {
	icon: React.ComponentType<{ className?: string }>
	label: string
	onClick: () => void
	testId?: string
	disabled?: boolean
}

function TitleMenuItem({ icon: Icon, label, onClick, testId, disabled }: TitleMenuItemProps) {
	return (
		<button
			type="button"
			role="menuitem"
			data-testid={testId}
			disabled={disabled}
			onClick={onClick}
			className={menuItemClass}>
			<Icon className="size-3.5 shrink-0" />
			<span className="truncate">{label}</span>
		</button>
	)
}

interface TitleLayout {
	shared: number
	actions: number
}

/**
 * Shared title bar used at the top of every page view: an optional back button,
 * the page title, view-specific controls, and the application menu buttons.
 * Controls that do not fit collapse into the "..." menu.
 */
export function TitleWidget({
	title,
	titleClassName,
	showBack,
	onBack,
	backLabel,
	actions,
	overflowActions = [],
	compact = false,
	showBorder = true,
	className,
	testId,
}: TitleWidgetProps) {
	const { t } = useAppTranslation()
	const resolvedBackLabel = backLabel ?? t("common:titleBar.back")
	const [menuOpen, setMenuOpen] = useState(false)
	const menuRef = useRef<HTMLDivElement>(null)

	const sharedActions: TitleWidgetAction[] = [
		{
			key: "new-task",
			icon: Pencil,
			label: t("common:titleBar.newTask"),
			onClick: () => vscode.postMessage({ type: "newTaskButtonClicked" }),
			testId: "title-widget-new-task",
		},
		{
			key: "marketplace",
			icon: Store,
			label: t("common:titleBar.marketplace"),
			onClick: () => window.postMessage({ type: "action", action: "marketplaceButtonClicked" }, "*"),
			testId: "title-widget-marketplace",
		},
		{
			key: "settings",
			icon: Settings,
			label: t("common:titleBar.settings"),
			onClick: () => vscode.postMessage({ type: "switchTab", tab: "settings" }),
			testId: "title-widget-settings",
		},
	]

	const menuOnlyActions: TitleWidgetAction[] = [
		{
			key: "history",
			icon: History,
			label: t("common:titleBar.history"),
			onClick: () => vscode.postMessage({ type: "switchTab", tab: "history" }),
			testId: "title-widget-history",
		},
		{
			key: "open-in-editor",
			icon: ExternalLink,
			label: t("common:titleBar.openInEditor"),
			onClick: () => vscode.postMessage({ type: "popoutButtonClicked" }),
			testId: "title-widget-open-in-editor",
		},
	]

	const rowRef = useRef<HTMLDivElement>(null)
	const titleRef = useRef<HTMLHeadingElement>(null)
	const pinnedRef = useRef<HTMLDivElement>(null)
	const avatarRef = useRef<HTMLDivElement>(null)
	const actionElements = useRef(new Map<string, HTMLDivElement>())
	const actionWidths = useRef(new Map<string, number>())

	const [layout, setLayout] = useState<TitleLayout>(() => ({
		shared: sharedActions.length,
		actions: overflowActions.length,
	}))

	const latest = useRef({
		showBack,
		hasTitle: Boolean(title),
		hasActions: actions != null,
		overflowActions,
		sharedCount: sharedActions.length,
		compact,
	})
	const measure = useCallback(() => {
		const row = rowRef.current
		if (!row) {
			return
		}
		const rowWidth = row.clientWidth
		if (rowWidth <= 0) {
			return
		}

		for (const [key, element] of actionElements.current) {
			const width = element.getBoundingClientRect().width
			if (width > 0) {
				actionWidths.current.set(key, width)
			}
		}

		const {
			showBack: hasBack,
			hasTitle,
			hasActions,
			overflowActions: viewActions,
			sharedCount,
			compact: compactNavigation,
		} = latest.current
		const viewActionWidths = viewActions.map((action) => actionWidths.current.get(action.key) ?? ICON_BUTTON_WIDTH)
		const pinnedWidth = hasActions ? (pinnedRef.current?.getBoundingClientRect().width ?? 0) : 0
		const moreWidth = menuRef.current?.getBoundingClientRect().width || MORE_BUTTON_WIDTH
		const avatarWidth = avatarRef.current?.getBoundingClientRect().width || AVATAR_WIDTH
		const backWidth = hasBack ? ICON_BUTTON_WIDTH + 4 : 0
		const titleWidth = hasTitle
			? Math.min(titleRef.current?.scrollWidth ?? 0, MAX_TITLE_RESERVE) + (hasBack ? 4 : 0)
			: 0

		const totalWidth = (visibleActions: number, visibleShared: number, titleReserve: number) => {
			const widths: number[] = []
			if (pinnedWidth > 0) {
				widths.push(pinnedWidth)
			}
			for (let index = 0; index < visibleActions; index++) {
				widths.push(viewActionWidths[index])
			}
			for (let index = 0; index < visibleShared; index++) {
				widths.push(ICON_BUTTON_WIDTH)
			}
			widths.push(moreWidth, avatarWidth)
			const itemsWidth = widths.reduce((sum, width) => sum + width, 0)
			const rightWidth = itemsWidth + Math.max(0, widths.length - 1) * ITEM_GAP
			return backWidth + titleReserve + ROW_GAP + rightWidth + SAFETY_MARGIN
		}

		let visibleShared = compactNavigation ? 0 : sharedCount
		let visibleActions = viewActions.length
		let titleReserve = titleWidth

		while (true) {
			if (totalWidth(visibleActions, visibleShared, titleReserve) <= rowWidth) {
				break
			}
			if (visibleShared > 0) {
				visibleShared--
				continue
			}
			if (visibleActions > 0) {
				visibleActions--
				continue
			}
			if (titleReserve > 0) {
				titleReserve = 0
				continue
			}
			break
		}

		setLayout((previous) =>
			previous.shared === visibleShared && previous.actions === visibleActions
				? previous
				: { shared: visibleShared, actions: visibleActions },
		)
	}, [])

	useLayoutEffect(() => {
		latest.current = {
			showBack,
			hasTitle: Boolean(title),
			hasActions: actions != null,
			overflowActions,
			sharedCount: sharedActions.length,
			compact,
		}
		measure()
	})

	useEffect(() => {
		if (typeof ResizeObserver === "undefined") {
			return
		}
		const observer = new ResizeObserver(() => measure())
		const targets = new Set<Element | null>([
			rowRef.current,
			pinnedRef.current,
			titleRef.current,
			menuRef.current,
			avatarRef.current,
			...actionElements.current.values(),
		])
		for (const target of targets) {
			if (target) {
				observer.observe(target)
			}
		}
		return () => observer.disconnect()
	}, [measure, layout.actions, overflowActions.length])

	useEffect(() => {
		if (!menuOpen) {
			return
		}

		const handleMouseDown = (event: MouseEvent) => {
			if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
				setMenuOpen(false)
			}
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				setMenuOpen(false)
			}
		}

		document.addEventListener("mousedown", handleMouseDown)
		document.addEventListener("keydown", handleKeyDown)
		return () => {
			document.removeEventListener("mousedown", handleMouseDown)
			document.removeEventListener("keydown", handleKeyDown)
		}
	}, [menuOpen])

	const setActionElement = useCallback((key: string, element: HTMLDivElement | null) => {
		if (element) {
			actionElements.current.set(key, element)
		} else {
			actionElements.current.delete(key)
		}
	}, [])

	const visibleActions = Math.min(layout.actions, overflowActions.length)
	const visibleShared = compact ? 0 : Math.min(layout.shared, sharedActions.length)
	const hiddenActions = overflowActions.slice(visibleActions)
	const hiddenShared = sharedActions.slice(visibleShared)
	const menuActions = [...hiddenActions, ...hiddenShared, ...menuOnlyActions]

	const runMenuAction = (action: () => void) => {
		setMenuOpen(false)
		action()
	}

	return (
		<div
			data-testid={testId ?? "title-widget"}
			className={cn(
				"relative z-20 flex h-10 shrink-0 items-center border-b bg-vscode-sideBar-background px-3 transition-colors duration-200",
				showBorder ? "border-vscode-panel-border" : "border-transparent",
				className,
			)}>
			<div ref={rowRef} className="flex min-w-0 flex-1 items-center justify-between gap-2">
				<div className="flex min-w-0 flex-1 items-center gap-1">
					{showBack && (
						<StandardTooltip content={resolvedBackLabel}>
							<button
								type="button"
								aria-label={resolvedBackLabel}
								data-testid="title-widget-back"
								onClick={onBack}
								className={cn(iconButtonClass, "-ml-1")}>
								<ArrowLeft className="size-4" />
								<span className="sr-only">{resolvedBackLabel}</span>
							</button>
						</StandardTooltip>
					)}
					{title ? (
						<h3
							ref={titleRef}
							className={cn("m-0 min-w-0 flex-1 truncate text-vscode-foreground", titleClassName)}>
							{title}
						</h3>
					) : null}
				</div>
				<div className="flex shrink-0 items-center gap-0.5">
					{actions != null ? (
						<div ref={pinnedRef} className="flex shrink-0 items-center gap-2">
							{actions}
						</div>
					) : null}
					{overflowActions.map((action, index) =>
						index < visibleActions ? (
							action.render ? (
								<div
									key={action.key}
									ref={(element) => setActionElement(action.key, element)}
									className="flex shrink-0 items-center">
									{action.render}
								</div>
							) : (
								<TitleIconButton
									key={action.key}
									icon={action.icon}
									title={action.tooltip ?? action.label}
									onClick={action.onClick}
									testId={action.testId}
									disabled={action.disabled}
									active={action.active}
								/>
							)
						) : null,
					)}
					{sharedActions.map((action, index) =>
						index < visibleShared ? (
							<TitleIconButton
								key={action.key}
								icon={action.icon}
								title={action.label}
								onClick={action.onClick}
								testId={action.testId}
							/>
						) : null,
					)}
					<div ref={menuRef} className="relative">
						<StandardTooltip content={t("common:titleBar.more")}>
							<button
								type="button"
								aria-label={t("common:titleBar.more")}
								aria-haspopup="menu"
								aria-expanded={menuOpen}
								data-testid="title-widget-more"
								onClick={() => setMenuOpen((open) => !open)}
								className={iconButtonClass}>
								<MoreHorizontal className="size-3.5" />
							</button>
						</StandardTooltip>
						{menuOpen && (
							<div
								role="menu"
								className={cn(
									"absolute top-[calc(100%+6px)] right-0 z-[9999] min-w-[180px] overflow-hidden rounded-md shadow-lg",
									"border border-[var(--vscode-menu-border,var(--vscode-widget-border,#3c3c3c))]",
									"bg-[var(--vscode-menu-background)]",
								)}>
								{menuActions.map((action) => (
									<TitleMenuItem
										key={action.key}
										icon={action.icon}
										label={action.label}
										testId={action.testId}
										disabled={action.disabled}
										onClick={() => runMenuAction(action.onClick)}
									/>
								))}
							</div>
						)}
					</div>
					<div ref={avatarRef} className="flex shrink-0 items-center">
						<ZooCodeAuthBadge className="ml-1" />
					</div>
				</div>
			</div>
		</div>
	)
}
