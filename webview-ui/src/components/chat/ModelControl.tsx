import React, { useCallback, useMemo, useState } from "react"
import { Brain, ChevronRight, Database, Gauge, Layers } from "lucide-react"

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

import { ApiConfigSelectorContent } from "./ApiConfigSelector"
import { CodeIndexPopover } from "./CodeIndexPopover"
import { IconButton } from "./IconButton"
import { ModelIcon, ModelSelectorContent, isUnsupportedModelProvider } from "./ModelSelector"
import { ProviderUsageDetails } from "./ProviderUsageDetails"
import {
	ReasoningEffortSelectorContent,
	getReasoningEffortLabel,
	getReasoningEffortOptions,
	getReasoningEffortSelection,
	type ReasoningEffortOption,
} from "./ReasoningEffortSelector"
import { SelectorPageHeader } from "./SelectorPageHeader"
import { useIndexingStatus } from "./hooks/useIndexingStatus"
import { chatMenuBoundsClassName, chatMenuSurfaceClassName, chatTriggerTooltipClassName } from "./chatControlStyles"

const CONTROL_ROW_CLASS =
	"flex min-h-8 w-full min-w-0 items-center gap-2 rounded-md border-0 bg-transparent px-2 py-1.5 text-left text-xs text-vscode-foreground hover:bg-vscode-list-hoverBackground cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-vscode-focusBorder disabled:cursor-not-allowed disabled:opacity-50"
const SECTION_CLASS = "flex flex-col gap-1 p-1.5"
const SECTION_LABEL_CLASS = "px-2 pt-1 text-[11px] font-medium text-vscode-descriptionForeground"

type ModelControlPage = "main" | "profile" | "model" | "reasoning" | "codeIndex"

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
 * Single toolbar button for the model-specific controls. Its one popover
 * contains the active profile, model, provider usage, reasoning effort, and
 * codebase indexing status, and navigates to each subpage in place.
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
	const [page, setPage] = useState<ModelControlPage>("main")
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
	const { indexingStatus, statusLabel, statusColorClass } = useIndexingStatus({ enabled: showCodeIndex })

	const currentConfigId = listApiConfigMeta?.find((config) => config.name === currentApiConfigName)?.id || ""
	const displayName = currentApiConfigName || ""
	const modelLabel = selectedModelInfo?.displayName ?? selectedModelId ?? ""

	const reasoningOptions = useMemo(
		() =>
			getReasoningEffortOptions(
				selectedModelInfo?.supportsReasoningEffort as boolean | ReasoningEffortOption[] | undefined,
				selectedModelInfo?.requiredReasoningEffort,
			),
		[selectedModelInfo?.supportsReasoningEffort, selectedModelInfo?.requiredReasoningEffort],
	)
	const hasReasoningOptions = reasoningOptions.length > 0
	const currentReasoning = getReasoningEffortSelection(apiConfiguration, reasoningOptions)

	const handleOpenChange = useCallback((nextOpen: boolean) => {
		setOpen(nextOpen)
		if (!nextOpen) {
			setPage("main")
		}
	}, [])

	const handleBack = useCallback(() => setPage("main"), [])

	const handleOpenSettings = useCallback(() => {
		vscode.postMessage({ type: "switchTab", tab: "settings" })
		setOpen(false)
		setPage("main")
	}, [])

	const handleOpenModel = useCallback(() => {
		if (isUnsupportedModelProvider(provider)) {
			handleOpenSettings()
			return
		}
		setPage("model")
	}, [provider, handleOpenSettings])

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

	const pageWidthClass =
		page === "model"
			? "w-[min(26rem,calc(100vw-16px))]"
			: page === "reasoning"
				? "w-[min(14rem,calc(100vw-16px))]"
				: page === "codeIndex"
					? "w-[min(28rem,calc(100vw-16px))]"
					: "w-[min(22rem,calc(100vw-16px))]"

	return (
		<Popover open={open} onOpenChange={handleOpenChange}>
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
				className={cn(chatMenuBoundsClassName, chatMenuSurfaceClassName, "flex flex-col p-0", pageWidthClass)}>
				{page === "main" && (
					<div className="flex min-h-0 w-full flex-col">
						<SelectorPageHeader
							title={t("chat:modelSelector.settings")}
							actions={
								<IconButton
									iconClass="codicon-settings-gear"
									title={t("chat:modelSelector.settings")}
									data-testid="model-control-settings"
									onClick={handleOpenSettings}
								/>
							}
						/>
						<section className={SECTION_CLASS}>
							<div className={SECTION_LABEL_CLASS}>{t("chat:modelSelector.profile")}</div>
							<button
								type="button"
								data-testid="model-control-profile-row"
								disabled={disabled}
								onClick={() => setPage("profile")}
								className={CONTROL_ROW_CLASS}>
								<Layers className="size-4 shrink-0 text-vscode-descriptionForeground" />
								<span className="min-w-0 flex-1 truncate text-left">{displayName}</span>
								<ChevronRight className="size-3.5 shrink-0 opacity-70" />
							</button>
						</section>
						<section className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border")}>
							<div className={SECTION_LABEL_CLASS}>{t("settings:codeIndex.modelLabel")}</div>
							<button
								type="button"
								data-testid="model-control-model-row"
								disabled={disabled}
								onClick={handleOpenModel}
								className={CONTROL_ROW_CLASS}>
								<ModelIcon
									modelId={selectedModelId}
									displayName={selectedModelInfo?.displayName}
									provider={provider}
								/>
								<span className="min-w-0 flex-1 truncate text-left">{modelLabel}</span>
								<ChevronRight className="size-3.5 shrink-0 opacity-70" />
							</button>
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
								<button
									type="button"
									data-testid="model-control-reasoning-row"
									disabled={disabled}
									onClick={() => setPage("reasoning")}
									className={CONTROL_ROW_CLASS}>
									<Brain className="size-4 shrink-0 text-vscode-descriptionForeground" />
									<span className="min-w-0 flex-1 truncate text-left">
										{getReasoningEffortLabel(t, currentReasoning)}
									</span>
									<ChevronRight className="size-3.5 shrink-0 opacity-70" />
								</button>
							</section>
						)}
						{showCodeIndex && (
							<section className={cn(SECTION_CLASS, "border-t border-vscode-dropdown-border")}>
								<div className={SECTION_LABEL_CLASS}>{t("settings:codeIndex.title")}</div>
								<button
									type="button"
									data-testid="model-control-code-index-row"
									disabled={disabled}
									onClick={() => setPage("codeIndex")}
									className={CONTROL_ROW_CLASS}>
									<Database className="size-4 shrink-0 text-vscode-descriptionForeground" />
									<span className="min-w-0 flex-1 truncate text-left">{statusLabel}</span>
									<span className={cn("size-2 shrink-0 rounded-full", statusColorClass)} />
									<ChevronRight className="size-3.5 shrink-0 opacity-70" />
								</button>
							</section>
						)}
					</div>
				)}
				{page === "profile" && (
					<ApiConfigSelectorContent
						value={currentConfigId}
						onChange={handleApiConfigChange}
						listApiConfigMeta={listApiConfigMeta || []}
						pinnedApiConfigs={pinnedApiConfigs}
						togglePinnedApiConfig={togglePinnedApiConfig ?? (() => {})}
						lockApiConfigAcrossModes={!!lockApiConfigAcrossModes}
						onToggleLockApiConfig={handleToggleLockApiConfig}
						onClose={handleBack}
						onBack={handleBack}
					/>
				)}
				{page === "model" && (
					<ModelSelectorContent
						key={`model:${currentConfigId}:${apiConfiguration.apiProvider}`}
						apiConfiguration={apiConfiguration}
						onClose={handleBack}
						onBack={handleBack}
					/>
				)}
				{page === "reasoning" && (
					<ReasoningEffortSelectorContent
						key={`effort:${currentConfigId}:${apiConfiguration.apiProvider}`}
						apiConfiguration={apiConfiguration}
						onClose={handleBack}
						onBack={handleBack}
					/>
				)}
				{page === "codeIndex" && (
					<CodeIndexPopover embedded indexingStatus={indexingStatus} onBack={handleBack} />
				)}
			</PopoverContent>
		</Popover>
	)
}
