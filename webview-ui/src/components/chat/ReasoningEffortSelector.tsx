import { useCallback, useMemo, useState } from "react"
import { Brain } from "lucide-react"
import { type ProviderSettings, type ReasoningEffortExtended, reasoningEfforts } from "@roo-code/types"

import { Popover, PopoverContent, PopoverTrigger, StandardTooltip } from "@/components/ui"
import { useRooPortal } from "@/components/ui/hooks/useRooPortal"
import { useSelectedModel } from "@/components/ui/hooks/useSelectedModel"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { cn } from "@/lib/utils"
import { vscode } from "@/utils/vscode"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { chatMenuBoundsClassName, chatMenuSurfaceClassName, chatTriggerTooltipClassName } from "./chatControlStyles"
import { SelectorPageHeader } from "./SelectorPageHeader"

export type ReasoningEffortOption = ReasoningEffortExtended | "disable"

const DEFAULT = "default" as const
export type ReasoningEffortSelection = ReasoningEffortOption | typeof DEFAULT
const isOff = (value: ReasoningEffortSelection) => value === "disable" || value === "none"

/**
 * Levels worth offering for a model. A `true` flag means "the vendor pattern":
 * the standard ladder plus an explicit off switch unless the model requires one.
 */
export const getReasoningEffortOptions = (
	supports: boolean | ReasoningEffortOption[] | undefined,
	required: boolean | undefined,
): ReadonlyArray<ReasoningEffortOption> => {
	if (supports === true) {
		return required ? reasoningEfforts : ["disable", ...reasoningEfforts]
	}

	if (Array.isArray(supports)) {
		return required ? supports.filter((option) => !isOff(option)) : supports
	}

	return []
}

export const getReasoningEffortSelection = (
	apiConfiguration: ProviderSettings,
	options: ReadonlyArray<ReasoningEffortOption>,
): ReasoningEffortSelection => {
	const stored = apiConfiguration?.reasoningEffort
	const storedOption = options.find((option) => option === stored)
	return (apiConfiguration.enableReasoningEffort === false ? options.find(isOff) : storedOption) ?? DEFAULT
}

export const getReasoningEffortLabel = (
	t: (key: string, options?: Record<string, unknown>) => string,
	value: ReasoningEffortSelection,
) =>
	value === DEFAULT
		? t("chat:modelSelector.effortDefault")
		: isOff(value)
			? t("chat:modelSelector.effortLevels.none")
			: t(`chat:modelSelector.effortLevels.${value}`)

interface ReasoningEffortSelectorProps {
	apiConfiguration: ProviderSettings
	disabled?: boolean
	title: string
	triggerClassName?: string
	/** Force compact icon-only (true) or full text label (false); omit to follow container width. */
	compact?: boolean
	/** Optional classes for the popover menu surface (e.g. higher z-index when nested). */
	menuClassName?: string
}

interface ReasoningEffortSelectorContentProps {
	apiConfiguration: ProviderSettings
	onClose: () => void
	onBack?: () => void
}

/** Reasoning effort choices shared by the standalone selector and the ModelControl subpage. */
export const ReasoningEffortSelectorContent = ({
	apiConfiguration,
	onClose,
	onBack,
}: ReasoningEffortSelectorContentProps) => {
	const { t } = useAppTranslation()
	const { currentApiConfigName } = useExtensionState()
	const { info: modelInfo } = useSelectedModel(apiConfiguration)

	const options = useMemo(
		() =>
			getReasoningEffortOptions(
				modelInfo?.supportsReasoningEffort as boolean | ReasoningEffortOption[] | undefined,
				modelInfo?.requiredReasoningEffort,
			),
		[modelInfo?.supportsReasoningEffort, modelInfo?.requiredReasoningEffort],
	)

	const current = getReasoningEffortSelection(apiConfiguration, options)
	const provider = apiConfiguration?.apiProvider

	const handleSelect = useCallback(
		(value: ReasoningEffortSelection) => {
			onClose()
			vscode.postMessage({
				type: "updateProfileModel",
				text: currentApiConfigName,
				values: {
					expectedProvider: provider,
					patch:
						value === DEFAULT
							? { reasoningEffort: null, enableReasoningEffort: null }
							: { reasoningEffort: value, enableReasoningEffort: value !== "disable" },
				},
			})
		},
		[currentApiConfigName, provider, onClose],
	)

	if (options.length === 0) {
		return null
	}

	const choices: ReasoningEffortSelection[] = [DEFAULT, ...options]

	return (
		<div className="flex min-h-0 w-full flex-col">
			<SelectorPageHeader title={t("chat:modelSelector.effortTitle")} onBack={onBack} />
			<div role="listbox" className="flex flex-col p-1">
				{choices.map((option) => (
					<button
						key={option}
						type="button"
						role="option"
						aria-selected={current === option}
						data-testid={`reasoning-effort-option-${option}`}
						onClick={() => handleSelect(option)}
						className={cn(
							"flex items-center gap-2 px-2 py-1 text-xs rounded cursor-pointer text-left",
							"hover:bg-vscode-list-hoverBackground",
							current === option
								? "bg-vscode-list-activeSelectionBackground text-vscode-list-activeSelectionForeground"
								: "",
						)}>
						<span className="w-3 shrink-0">{current === option ? "✓" : ""}</span>
						<span className="min-w-0 wrap-anywhere">{getReasoningEffortLabel(t, option)}</span>
					</button>
				))}
			</div>
		</div>
	)
}

export const ReasoningEffortSelector = ({
	apiConfiguration,
	disabled = false,
	title,
	triggerClassName = "",
	compact,
	menuClassName,
}: ReasoningEffortSelectorProps) => {
	const { t } = useAppTranslation()
	const portalContainer = useRooPortal("roo-portal")
	const { info: modelInfo } = useSelectedModel(apiConfiguration)
	const [open, setOpen] = useState(false)

	const options = useMemo(
		() =>
			getReasoningEffortOptions(
				modelInfo?.supportsReasoningEffort as boolean | ReasoningEffortOption[] | undefined,
				modelInfo?.requiredReasoningEffort,
			),
		[modelInfo?.supportsReasoningEffort, modelInfo?.requiredReasoningEffort],
	)

	if (options.length === 0) {
		return null
	}

	const current = getReasoningEffortSelection(apiConfiguration, options)

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<StandardTooltip
				open={open ? false : undefined}
				content={`${title}: ${getReasoningEffortLabel(t, current)}`}
				className={chatTriggerTooltipClassName}>
				<PopoverTrigger
					disabled={disabled}
					data-testid="reasoning-effort-selector-trigger"
					aria-label={`${title}: ${getReasoningEffortLabel(t, current)}`}
					className={cn(
						"flex items-center gap-0.5 whitespace-nowrap text-ellipsis overflow-hidden",
						"bg-transparent border-0 text-vscode-foreground",
						"transition-colors duration-150 focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder",
						disabled ? "opacity-50 cursor-not-allowed" : "opacity-80 hover:opacity-100 cursor-pointer",
						triggerClassName,
					)}>
					<Brain
						aria-hidden="true"
						className={cn(
							"size-3.5 shrink-0",
							compact === undefined ? "hidden @max-[520px]/composer:block" : compact ? "block" : "hidden",
						)}
					/>
					<span
						className={cn(
							"min-w-0 truncate",
							compact === undefined ? "@max-[520px]/composer:hidden" : compact ? "hidden" : "inline",
						)}>
						{getReasoningEffortLabel(t, current)}
					</span>
				</PopoverTrigger>
			</StandardTooltip>
			<PopoverContent
				data-testid="reasoning-effort-selector-menu"
				align="start"
				side="top"
				sideOffset={4}
				collisionPadding={8}
				container={portalContainer}
				onOpenAutoFocus={(e) => e.preventDefault()}
				onCloseAutoFocus={(e) => e.preventDefault()}
				className={cn(
					chatMenuBoundsClassName,
					chatMenuSurfaceClassName,
					"w-[min(12rem,calc(100vw-16px))] p-0",
					menuClassName,
				)}>
				<ReasoningEffortSelectorContent apiConfiguration={apiConfiguration} onClose={() => setOpen(false)} />
			</PopoverContent>
		</Popover>
	)
}
