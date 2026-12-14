import React, { useCallback, useMemo, useState } from "react"
import { Gauge } from "lucide-react"

import { type ProviderSettings, type ProviderName, providerIdentifiers, isRetiredProvider } from "@roo-code/types"

import { cn } from "@/lib/utils"
import { enabledSelectorTriggerClassName, selectorTriggerClassName } from "@/components/ui/selectorTriggerStyles"
import { useRooPortal } from "@/components/ui/hooks/useRooPortal"
import { useProviderUsage } from "@/components/ui/hooks/useProviderUsage"
import { useSelectedModel } from "@/components/ui/hooks/useSelectedModel"
import { Popover, PopoverContent, PopoverTrigger, StandardTooltip } from "@/components/ui"
import { useExtensionState } from "@/context/ExtensionStateContext"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { vscode } from "@/utils/vscode"

import { ApiConfigSelector } from "./ApiConfigSelector"
import { IndexingStatusBadge } from "./IndexingStatusBadge"
import { ModelIcon, ModelSelector } from "./ModelSelector"
import { ProviderUsageDetails } from "./ProviderUsageDetails"
import {
	ReasoningEffortSelector,
	getReasoningEffortOptions,
	type ReasoningEffortOption,
} from "./ReasoningEffortSelector"
import { chatMenuBoundsClassName, chatMenuSurfaceClassName, chatTriggerTooltipClassName } from "./chatControlStyles"

const CONTROL_ROW_CLASS =
	"flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-xs text-vscode-foreground hover:bg-vscode-list-hoverBackground cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder"
const SECTION_CLASS = "flex flex-col gap-1 p-1.5"
const SECTION_LABEL_CLASS = "px-2 pt-1 text-[11px] font-medium text-vscode-descriptionForeground"

interface ModelControlProps {
	apiConfiguration: ProviderSettings
	disabled?: boolean
	/** Render only the model icon on the trigger when the toolbar is ultra-narrow. */
	compact?: boolean
	/** Include the codebase indexing row in the popover. */
	showCodeIndex?: boolean
	triggerClassName?: string
}

/**
 * Single toolbar button for the model-specific controls. The popover shows
 * the active profile, model, provider usage, reasoning effort, and codebase
 * indexing status. Each actionable row opens its corresponding selector.
 */
export const ModelControl = ({
	apiConfiguration,
	disabled = false,
	compact = false,
	showCodeIndex = true,
	triggerClassName = "",
}: ModelControlProps) => {
	const { t } = useAppTranslation()
	const portalContainer = useRooPortal("roo-portal")
	const [open, setOpen] = useState(false)
	const {
		currentApiConfigName,
		listApiConfigMeta,
		pinnedApiConfigs,
		togglePinnedApiConfig,
		lockApiConfigAcrossModes,
	} = useExtensionState()

	const providerRaw = apiConfiguration.apiProvider || providerIdentifiers.openrouter
	const provider: ProviderName | undefined = isRetiredProvider(providerRaw) ? undefined : providerRaw

	const { data: providerUsage } = useProviderUsage(apiConfiguration, {
		enabled: open && Boolean(provider),
	})
	const { id: selectedModelId, info: selectedModelInfo } = useSelectedModel(apiConfiguration)

	const currentConfigId = listApiConfigMeta?.find((config) => config.name === currentApiConfigName)?.id || ""
	const displayName = currentApiConfigName || ""
	const modelLabel = selectedModelInfo?.displayName ?? selectedModelId ?? ""

	const hasReasoningOptions = useMemo(
		() =>
			getReasoningEffortOptions(
				selectedModelInfo?.supportsReasoningEffort as boolean | ReasoningEffortOption[] | undefined,
				selectedModelInfo?.requiredReasoningEffort,
			).length > 0,
		[selectedModelInfo?.supportsReasoningEffort, selectedModelInfo?.requiredReasoningEffort],
	)

	const handleApiConfigChange = useCallback((value: string) => {
		vscode.postMessage({ type: "loadApiConfigurationById", text: value })
	}, [])

	const handleToggleLockApiConfig = useCallback(() => {
		vscode.postMessage({ type: "lockApiConfigAcrossModes", bool: !lockApiConfigAcrossModes })
	}, [lockApiConfigAcrossModes])

	const triggerAriaLabel = modelLabel ? `${t("chat:selectModel")}: ${modelLabel}` : t("chat:selectModel")
	const triggerClasses = cn(
		"inline-flex items-center gap-1.5 relative whitespace-nowrap px-1.5 py-1 text-xs",
		selectorTriggerClassName,
		disabled ? "opacity-50 cursor-not-allowed" : enabledSelectorTriggerClassName,
		triggerClassName,
	)

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<StandardTooltip
				open={open ? false : undefined}
				content={modelLabel ? `${t("chat:selectModel")}: ${modelLabel}` : t("chat:selectModel")}
				className={chatTriggerTooltipClassName}>
				<PopoverTrigger
					disabled={disabled}
					data-testid="model-control-trigger"
					aria-label={triggerAriaLabel}
					className={triggerClasses}>
					<ModelIcon
						modelId={selectedModelId}
						displayName={selectedModelInfo?.displayName}
						provider={provider}
					/>
					{!compact && <span className="min-w-0 truncate text-left">{modelLabel}</span>}
				</PopoverTrigger>
			</StandardTooltip>
			<PopoverContent
				data-testid="model-control-popover"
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
					"flex w-[min(22rem,calc(100vw-16px))] flex-col p-0",
				)}>
				<div className="flex min-h-0 w-full flex-col">
					<section className={SECTION_CLASS}>
						<div className={SECTION_LABEL_CLASS}>{t("chat:modelSelector.profile")}</div>
						<ApiConfigSelector
							value={currentConfigId}
							displayName={displayName}
							disabled={disabled}
							title={t("chat:selectProfile")}
							onChange={handleApiConfigChange}
							triggerClassName={CONTROL_ROW_CLASS}
							alwaysShowName
							listApiConfigMeta={listApiConfigMeta || []}
							pinnedApiConfigs={pinnedApiConfigs}
							togglePinnedApiConfig={togglePinnedApiConfig ?? (() => {})}
							lockApiConfigAcrossModes={!!lockApiConfigAcrossModes}
							onToggleLockApiConfig={handleToggleLockApiConfig}
							menuClassName="z-[60]"
						/>
					</section>
					<section className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border")}>
						<div className={SECTION_LABEL_CLASS}>{t("settings:codeIndex.modelLabel")}</div>
						<ModelSelector
							key={`model:${currentConfigId}:${apiConfiguration.apiProvider}`}
							apiConfiguration={apiConfiguration}
							disabled={disabled}
							title={t("chat:selectModel")}
							triggerClassName={CONTROL_ROW_CLASS}
							menuClassName="z-[60]"
						/>
					</section>
					{providerUsage && providerUsage.limits.length > 0 && (
						<section
							data-testid="model-control-usage"
							className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border p-2.5")}>
							<div className="flex items-center gap-2 text-xs font-medium text-vscode-foreground">
								<Gauge className="size-3.5 shrink-0 opacity-85" />
								<span>{t("chat:modelSelector.usage")}</span>
							</div>
							<div className="mt-1 rounded-lg border border-vscode-dropdown-border bg-vscode-editor-background/60 p-2.5 text-xs">
								<ProviderUsageDetails usage={providerUsage} />
							</div>
						</section>
					)}
					{hasReasoningOptions && (
						<section className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border")}>
							<div className={SECTION_LABEL_CLASS}>{t("chat:modelSelector.effortTitle")}</div>
							<ReasoningEffortSelector
								key={`effort:${currentConfigId}:${apiConfiguration.apiProvider}`}
								apiConfiguration={apiConfiguration}
								disabled={disabled}
								title={t("settings:providers.reasoningEffort.label")}
								triggerClassName={CONTROL_ROW_CLASS}
								compact={false}
								menuClassName="z-[60]"
							/>
						</section>
					)}
					{showCodeIndex && (
						<section className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border")}>
							<div className={SECTION_LABEL_CLASS}>{t("settings:codeIndex.title")}</div>
							<IndexingStatusBadge variant="row" />
						</section>
					)}
				</div>
			</PopoverContent>
		</Popover>
	)
}
