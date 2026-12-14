import React from "react"
import { Fzf } from "fzf"
import { Check, Cpu, Network, Pin, Terminal, X } from "lucide-react"
import { RiGrokAiFill, RiOpenaiFill, RiZhipuAiFill } from "react-icons/ri"
import {
	SiAnthropic,
	SiDeepseek,
	SiGithubcopilot,
	SiGoogle,
	SiGooglecloud,
	SiGooglegemini,
	SiMeta,
	SiMinimax,
	SiMistralai,
	SiMoonshotai,
	SiNvidia,
	SiOllama,
	SiOpenrouter,
	SiQwen,
	SiVercel,
	SiXiaomi,
} from "react-icons/si"

import {
	type ProviderSettings,
	type ProviderName,
	type ModelInfo,
	providerIdentifiers,
	isRetiredProvider,
} from "@roo-code/types"

import { cn } from "@/lib/utils"
import { enabledSelectorTriggerClassName, selectorTriggerClassName } from "@/components/ui/selectorTriggerStyles"
import { useRooPortal } from "@/components/ui/hooks/useRooPortal"
import { useRouterModels } from "@/components/ui/hooks/useRouterModels"
import { useSelectedModel } from "@/components/ui/hooks/useSelectedModel"
import { Popover, PopoverContent, PopoverTrigger, StandardTooltip } from "@/components/ui"
import { useAppTranslation } from "@/i18n/TranslationContext"
import { vscode } from "@/utils/vscode"
import { formatLargeNumber } from "@/utils/format"
import { useExtensionState } from "@/context/ExtensionStateContext"
import {
	isStaticModelProvider,
	getStaticModelsForProvider,
	getProviderModelConfig,
	handleModelChangeSideEffects,
} from "@/components/settings/utils/providerModelConfig"
import { filterModels } from "@/components/settings/utils/organizationFilters"

import { IconButton } from "./IconButton"
import { SelectorPageHeader } from "./SelectorPageHeader"
import { chatMenuBoundsClassName, chatMenuSurfaceClassName, chatTriggerTooltipClassName } from "./chatControlStyles"
import {
	getModelReasoningSummary,
	ModelCapabilityIcons,
	ModelCapabilityTooltipContent,
} from "@/components/common/ModelCapabilities"

const providerIcons: Partial<Record<ProviderName, React.ElementType<{ className?: string }>>> = {
	[providerIdentifiers.anthropic]: SiAnthropic,
	[providerIdentifiers.commandCode]: Terminal,
	[providerIdentifiers.deepseek]: SiDeepseek,
	[providerIdentifiers.gemini]: SiGooglegemini,
	[providerIdentifiers.githubCopilot]: SiGithubcopilot,
	[providerIdentifiers.mimo]: SiXiaomi,
	[providerIdentifiers.mistral]: SiMistralai,
	[providerIdentifiers.ollama]: SiOllama,
	[providerIdentifiers.openai]: Network,
	[providerIdentifiers.openaiCodex]: RiOpenaiFill,
	[providerIdentifiers.openaiNative]: RiOpenaiFill,
	[providerIdentifiers.openrouter]: SiOpenrouter,
	[providerIdentifiers.qwenCode]: SiQwen,
	[providerIdentifiers.vercelAiGateway]: SiVercel,
	[providerIdentifiers.vertex]: SiGooglecloud,
	[providerIdentifiers.zooGateway]: Network,
}

const modelFamilies = [
	{ name: "gemini", pattern: /^(?:google[ :.-]+)?gemini(?:\b|_)/i, icon: SiGooglegemini },
	{ name: "gemma", pattern: /^(?:google[ :.-]+)?gemma(?:\b|_)/i, icon: SiGoogle },
	{ name: "claude", pattern: /^(?:anthropic|claude)(?:\b|_)/i, icon: SiAnthropic },
	{ name: "openai", pattern: /^(?:openai|gpt|chatgpt|codex|o[134])(?:\b|_)/i, icon: RiOpenaiFill },
	{ name: "deepseek", pattern: /^deepseek(?:\b|_)/i, icon: SiDeepseek },
	{ name: "qwen", pattern: /^(?:qwen\d*|qwq|alibaba|tongyi)(?:\b|_)/i, icon: SiQwen },
	{
		name: "mistral",
		pattern: /^(?:mistral(?:ai)?|mixtral|codestral|devstral|ministral)(?:\b|_)/i,
		icon: SiMistralai,
	},
	{ name: "llama", pattern: /^(?:meta(?:-llama)?|llama\d*)(?:\b|_)/i, icon: SiMeta },
	{ name: "grok", pattern: /^(?:x-ai|xai|grok)(?:\b|_)/i, icon: RiGrokAiFill },
	{ name: "kimi", pattern: /^(?:moonshot(?:ai)?|kimi)(?:\b|_)/i, icon: SiMoonshotai },
	{ name: "glm", pattern: /^(?:z-ai|zai|zhipu(?:ai)?|glm\d*)(?:\b|_)/i, icon: RiZhipuAiFill },
	{ name: "minimax", pattern: /^minimax(?:\b|_)/i, icon: SiMinimax },
	{ name: "mimo", pattern: /^(?:mimo|xiaomi)(?:\b|_)/i, icon: SiXiaomi },
	{ name: "nemotron", pattern: /^(?:nvidia|nemotron)(?:\b|_)/i, icon: SiNvidia },
] as const

export function ModelIcon({
	modelId,
	displayName,
	provider,
}: {
	modelId?: string
	displayName?: string
	provider?: ProviderName
}) {
	// An ID can look like "gateway/vendor/model". Prefer the actual model segment over its namespace.
	const candidates = modelId?.trim().split("/").reverse() ?? []
	if (displayName) candidates.push(displayName.trim())
	let family: (typeof modelFamilies)[number] | undefined
	for (const candidate of candidates) {
		family = modelFamilies.find(({ pattern }) => pattern.test(candidate))
		if (family) break
	}
	const Icon = family?.icon ?? (provider && providerIcons[provider]) ?? Cpu
	return (
		<span
			aria-hidden="true"
			data-provider={provider}
			data-model-icon={family?.name ?? provider ?? "generic"}
			className="inline-flex shrink-0">
			<Icon className="size-3.5" />
		</span>
	)
}

const SEARCH_THRESHOLD = 6

const BEDROCK_CUSTOM_ARN_MODEL_ID = "custom-arn"

// Providers whose model can only be picked via a bespoke Settings UI
// (freeform text, local model discovery, or a compound vendor/family selector)
// rather than a simple id list.
const UNSUPPORTED_QUICK_PICK_PROVIDERS: ProviderName[] = [
	providerIdentifiers.openai,
	providerIdentifiers.ollama,
	providerIdentifiers.lmstudio,
	providerIdentifiers.vscodeLm,
]

function getModelIdField(provider: ProviderName): string | undefined {
	return getProviderModelConfig(provider)?.field
}

export function isUnsupportedModelProvider(provider: ProviderName | undefined): boolean {
	const field = provider ? getModelIdField(provider) : undefined
	return !provider || !field || UNSUPPORTED_QUICK_PICK_PROVIDERS.includes(provider)
}

function useModelListForProvider(provider: ProviderName | undefined, apiConfiguration: ProviderSettings) {
	const isStatic = provider ? isStaticModelProvider(provider) : false
	const field = provider ? getModelIdField(provider) : undefined
	const isUnsupported = isUnsupportedModelProvider(provider)
	const isRouterProvider = !isStatic && !isUnsupported
	const fetchesStaticFallbackCatalog =
		(provider === providerIdentifiers.friendli || provider === providerIdentifiers.deepseek) && !isUnsupported

	const routerModels = useRouterModels({ provider, enabled: isRouterProvider || fetchesStaticFallbackCatalog })
	const allRouterModels = routerModels.data
	const routerModelsData = allRouterModels as Record<string, Record<string, ModelInfo>> | undefined
	const isLoading = isRouterProvider && routerModels.isLoading

	return React.useMemo(() => {
		if (!provider || !field || isUnsupported) {
			return { isUnsupported: true as const, field: undefined, models: null, isLoading: false }
		}

		const models = isStatic
			? getStaticModelsForProvider(provider, undefined, apiConfiguration, allRouterModels)
			: (routerModelsData?.[provider] ?? null)

		return { isUnsupported: false as const, field, models, isLoading }
	}, [provider, field, isUnsupported, isStatic, apiConfiguration, allRouterModels, routerModelsData, isLoading])
}

interface ModelSelectorProps {
	apiConfiguration: ProviderSettings
	disabled?: boolean
	title: string
	triggerClassName?: string
	/** Render only the model icon when the toolbar is ultra-narrow. */
	iconOnly?: boolean
	/** Optional classes for the popover menu surface (e.g. higher z-index when nested). */
	menuClassName?: string
}

interface ModelSelectorContentProps {
	apiConfiguration: ProviderSettings
	onClose: () => void
	onBack?: () => void
}

/** Model list shared by the standalone selector and the ModelControl subpage. */
export const ModelSelectorContent = ({ apiConfiguration, onClose, onBack }: ModelSelectorContentProps) => {
	const [compactView, setCompactView] = React.useState(true)
	const [searchValue, setSearchValue] = React.useState("")
	const searchInputRef = React.useRef<HTMLInputElement>(null)
	const { t } = useAppTranslation()
	const { organizationAllowList, currentApiConfigName, pinnedModels, togglePinnedModel } = useExtensionState()

	const providerRaw = apiConfiguration.apiProvider || providerIdentifiers.openrouter
	const provider: ProviderName | undefined = isRetiredProvider(providerRaw) ? undefined : providerRaw

	const { id: selectedModelId, info: selectedModelInfo } = useSelectedModel(apiConfiguration)
	const { field, models, isLoading } = useModelListForProvider(provider, apiConfiguration)

	const filteredModelRecord = React.useMemo(
		() => filterModels(models, provider, organizationAllowList),
		[models, provider, organizationAllowList],
	)

	const modelIds = React.useMemo(() => {
		if (!filteredModelRecord) return []
		return Object.entries(filteredModelRecord)
			.filter(([id, info]) => {
				if (id === selectedModelId) return true
				// The host cannot set awsCustomArn, so picking this here would save a model id without an ARN.
				if (id === BEDROCK_CUSTOM_ARN_MODEL_ID) return false
				return !info.deprecated
			})
			.map(([id]) => id)
			.sort((a, b) => a.localeCompare(b))
	}, [filteredModelRecord, selectedModelId])

	const searchableItems = React.useMemo(
		() =>
			modelIds.map((id) => ({
				id,
				searchStr: [id, filteredModelRecord?.[id]?.displayName].filter(Boolean).join(" "),
			})),
		[modelIds, filteredModelRecord],
	)

	const fzfInstance = React.useMemo(
		() => (searchableItems.length > 0 ? new Fzf(searchableItems, { selector: (item) => item.searchStr }) : null),
		[searchableItems],
	)

	const filteredModelIds = React.useMemo(() => {
		if (!searchValue || !fzfInstance) return modelIds
		return fzfInstance
			.find(searchValue)
			.slice(0, 80)
			.map((result) => result.item.id)
	}, [modelIds, searchValue, fzfInstance])

	const showSearch = modelIds.length > SEARCH_THRESHOLD

	// The host merges this patch into the latest stored profile, so a stale
	// snapshot cannot overwrite newer settings. `null` clears a key.
	const handleModelChange = React.useCallback(
		(modelIdField: string, modelId: string) => {
			if (!provider) return

			const patch: Record<string, unknown> = { [modelIdField]: modelId }
			if (selectedModelInfo?.supportsReasoningEffort) {
				patch.enableReasoningEffort = null
			}

			handleModelChangeSideEffects(provider, modelId, (f, v) => {
				// The host accepts only `null` to clear a key, but the shared helper clears Bedrock fields with "".
				patch[f] = v === undefined || v === "" ? null : v
			})

			vscode.postMessage({
				type: "updateProfileModel",
				text: currentApiConfigName,
				values: { expectedProvider: provider, patch },
			})
		},
		[currentApiConfigName, provider, selectedModelInfo?.supportsReasoningEffort],
	)

	const handleSelect = React.useCallback(
		(modelId: string) => {
			if (!field) return
			if (modelId !== selectedModelId) handleModelChange(field, modelId)
			setSearchValue("")
			onClose()
		},
		[field, handleModelChange, selectedModelId, onClose],
	)

	const modelPinKey = React.useCallback((id: string) => `${provider ?? "default"}:${id}`, [provider])

	const { pinnedModelIds, unpinnedModelIds } = React.useMemo(() => {
		const pinned: string[] = []
		const unpinned: string[] = []
		for (const id of filteredModelIds) {
			if (pinnedModels?.[modelPinKey(id)]) {
				pinned.push(id)
			} else {
				unpinned.push(id)
			}
		}
		return { pinnedModelIds: pinned, unpinnedModelIds: unpinned }
	}, [filteredModelIds, modelPinKey, pinnedModels])

	const handleTogglePinModel = React.useCallback(
		(modelId: string) => {
			const key = modelPinKey(modelId)
			togglePinnedModel?.(key)
			vscode.postMessage({ type: "toggleModelPin", text: key })
		},
		[modelPinKey, togglePinnedModel],
	)

	const onClearSearch = React.useCallback(() => {
		setSearchValue("")
		searchInputRef.current?.focus()
	}, [])

	React.useEffect(() => {
		if (showSearch) {
			searchInputRef.current?.focus()
		}
	}, [showSearch])

	const renderModelRow = (modelId: string, isPinned: boolean) => {
		const isSelected = modelId === selectedModelId
		const modelInfo = filteredModelRecord?.[modelId]
		const reasoning = getModelReasoningSummary(modelInfo)
		const parts: string[] = []
		if (typeof modelInfo?.contextWindow === "number" && modelInfo.contextWindow > 0) {
			parts.push(`${formatLargeNumber(modelInfo.contextWindow, t)} ${t("chat:modelSelector.contextShort")}`)
		}
		if (typeof modelInfo?.maxTokens === "number" && modelInfo.maxTokens > 0) {
			parts.push(`${formatLargeNumber(modelInfo.maxTokens, t)} ${t("chat:modelSelector.outputShort")}`)
		}
		if (reasoning.shortHint !== null) {
			parts.push(reasoning.shortHint || t("chat:modelSelector.reasoningSupported"))
		}

		const pinLabel = isPinned ? t("chat:unpin") : t("chat:pin")

		return (
			<div
				key={isPinned ? `pinned:${modelId}` : modelId}
				className={cn(
					"group flex items-center gap-0.5 pr-1.5 hover:bg-vscode-list-hoverBackground",
					isSelected && "bg-vscode-list-activeSelectionBackground text-vscode-list-activeSelectionForeground",
				)}>
				<button
					type="button"
					onClick={() => handleSelect(modelId)}
					aria-current={isSelected ? "true" : undefined}
					className={cn(
						"flex-1 min-w-0 px-3 text-sm text-left cursor-pointer flex flex-col gap-0.5 bg-transparent border-0 text-inherit focus-visible:outline focus-visible:outline-1 focus-visible:outline-vscode-focusBorder",
						compactView ? "py-1.5" : "py-2",
					)}
					data-testid="model-selector-item">
					<div className="flex min-w-0 items-center gap-2.5">
						<ModelIcon modelId={modelId} displayName={modelInfo?.displayName} provider={provider} />
						<span data-testid="model-selector-name" className="min-w-0 flex-1 break-words">
							{modelInfo?.displayName ?? modelId}
						</span>
						{!compactView && modelInfo && (
							<StandardTooltip
								side="top"
								delay={200}
								maxWidth={280}
								className={chatTriggerTooltipClassName}
								content={<ModelCapabilityTooltipContent modelId={modelId} modelInfo={modelInfo} />}>
								<span
									data-testid="model-selector-caps-trigger"
									className="inline-flex shrink-0 items-center">
									<ModelCapabilityIcons modelInfo={modelInfo} showFallbackInfo />
								</span>
							</StandardTooltip>
						)}
						<Check
							className={cn("size-4 shrink-0", isSelected ? "opacity-100" : "opacity-0")}
							data-testid="model-selector-check"
						/>
					</div>
					{!compactView && parts.length > 0 && (
						<div className="min-w-0 break-words text-[11px] leading-tight text-vscode-descriptionForeground opacity-75">
							{parts.join(" · ")}
						</div>
					)}
				</button>
				<button
					type="button"
					data-testid="model-selector-pin-model"
					aria-label={pinLabel}
					title={pinLabel}
					aria-pressed={isPinned}
					onClick={() => handleTogglePinModel(modelId)}
					className={cn(
						"inline-flex size-6 shrink-0 items-center justify-center rounded border-0 bg-transparent cursor-pointer hover:bg-vscode-toolbar-hoverBackground",
						isPinned
							? "text-vscode-focusBorder"
							: "opacity-30 group-hover:opacity-85 hover:!opacity-100 focus-visible:opacity-100",
						!compactView && "self-start mt-1.5",
					)}>
					<Pin className={cn("size-3.5", isPinned && "fill-current")} />
				</button>
			</div>
		)
	}

	return (
		<div className="flex min-h-0 w-full flex-col" data-testid="model-selector-content">
			<SelectorPageHeader
				title={t("chat:modelSelector.title")}
				onBack={onBack}
				showBorder={false}
				actions={
					<>
						{showSearch && (
							<StandardTooltip content={t("chat:modelSelector.description")}>
								<span className="codicon codicon-info text-xs text-vscode-descriptionForeground opacity-70 hover:opacity-100 cursor-help" />
							</StandardTooltip>
						)}
						<IconButton
							iconClass={compactView ? "codicon-list-unordered" : "codicon-list-flat"}
							title={compactView ? t("chat:modelSelector.fullView") : t("chat:modelSelector.shortView")}
							aria-pressed={compactView}
							data-testid="model-selector-view-toggle"
							onClick={() => setCompactView((prev) => !prev)}
						/>
					</>
				}
			/>

			{showSearch ? (
				<div className="relative shrink-0 border-b border-vscode-dropdown-border px-2 pt-1 pb-2">
					<input
						aria-label={t("common:ui.search_placeholder")}
						ref={searchInputRef}
						value={searchValue}
						onChange={(e) => setSearchValue(e.target.value)}
						placeholder={t("chat:modelSelector.searchPlaceholder")}
						className="w-full h-8 px-2 py-1 text-xs bg-vscode-input-background text-vscode-input-foreground border border-vscode-input-border rounded focus:outline-0"
						data-testid="model-search-input"
					/>
					{searchValue.length > 0 && (
						<div className="absolute right-4 top-0 bottom-0 flex items-center justify-center">
							<X
								className="text-vscode-input-foreground opacity-50 hover:opacity-100 size-4 p-0.5 cursor-pointer"
								onClick={onClearSearch}
							/>
						</div>
					)}
				</div>
			) : (
				<div className="shrink-0 border-b border-vscode-dropdown-border px-3 pt-1.5 pb-2.5">
					<p className="m-0 text-xs text-vscode-descriptionForeground">
						{t("chat:modelSelector.description")}
					</p>
				</div>
			)}

			<div className="max-h-[300px] min-h-12 overflow-y-auto">
				{isLoading ? (
					<div className="py-2 px-3 text-sm text-vscode-foreground/70" role="status">
						{t("chat:modelSelector.loading")}
					</div>
				) : filteredModelIds.length === 0 ? (
					<div className="py-2 px-3 text-sm text-vscode-foreground/70">{t("common:ui.no_results")}</div>
				) : (
					<div className="py-1">
						{pinnedModelIds.length > 0 && (
							<div className="border-b border-vscode-dropdown-border/70 pb-1 mb-1">
								<div className="px-3 py-1 text-[11px] font-medium text-vscode-descriptionForeground flex items-center gap-1">
									<Pin className="size-3 shrink-0 opacity-75" />
									<span>{t("chat:modelSelector.pinnedModels")}</span>
								</div>
								{pinnedModelIds.map((modelId) => renderModelRow(modelId, true))}
							</div>
						)}
						{pinnedModelIds.length > 0 && unpinnedModelIds.length > 0 && (
							<div className="px-3 py-1 text-[11px] font-medium text-vscode-descriptionForeground">
								{t("chat:modelSelector.allModels")}
							</div>
						)}
						{unpinnedModelIds.map((modelId) => renderModelRow(modelId, false))}
					</div>
				)}
			</div>
		</div>
	)
}

export const ModelSelector = ({
	apiConfiguration,
	disabled = false,
	title,
	triggerClassName = "",
	iconOnly = false,
	menuClassName,
}: ModelSelectorProps) => {
	const [open, setOpen] = React.useState(false)
	const portalContainer = useRooPortal("roo-portal")
	const { t } = useAppTranslation()

	const providerRaw = apiConfiguration.apiProvider || providerIdentifiers.openrouter
	const provider: ProviderName | undefined = isRetiredProvider(providerRaw) ? undefined : providerRaw

	const { id: selectedModelId, info: selectedModelInfo } = useSelectedModel(apiConfiguration)
	const { isUnsupported } = useModelListForProvider(provider, apiConfiguration)

	const triggerLabel = selectedModelInfo?.displayName ?? selectedModelId ?? ""
	const triggerAriaLabel = triggerLabel ? `${title}: ${triggerLabel}` : title
	const triggerContent = (
		<>
			<ModelIcon modelId={selectedModelId} displayName={selectedModelInfo?.displayName} provider={provider} />
			{!iconOnly && <span className="min-w-0 truncate text-left">{triggerLabel}</span>}
		</>
	)

	const openSettings = React.useCallback(() => {
		vscode.postMessage({ type: "switchTab", tab: "settings" })
		setOpen(false)
	}, [])

	const triggerClasses = cn(
		"inline-flex items-center gap-1.5 relative whitespace-nowrap px-1.5 py-1 text-xs",
		selectorTriggerClassName,
		disabled ? "opacity-50 cursor-not-allowed" : enabledSelectorTriggerClassName,
		triggerClassName,
	)

	if (isUnsupported) {
		return (
			<StandardTooltip
				content={t("chat:modelSelector.unsupportedTooltip")}
				className={chatTriggerTooltipClassName}>
				<button
					type="button"
					disabled={disabled}
					data-testid="model-selector-unsupported-trigger"
					onClick={openSettings}
					className={triggerClasses}>
					{triggerContent}
				</button>
			</StandardTooltip>
		)
	}

	return (
		<Popover open={open} onOpenChange={setOpen} data-testid="model-selector-root">
			<StandardTooltip
				open={open ? false : undefined}
				content={triggerLabel ? `${title}: ${triggerLabel}` : title}
				className={chatTriggerTooltipClassName}>
				<PopoverTrigger
					disabled={disabled}
					data-testid="model-selector-trigger"
					aria-label={triggerAriaLabel}
					className={triggerClasses}>
					{triggerContent}
				</PopoverTrigger>
			</StandardTooltip>
			<PopoverContent
				data-testid="model-selector-popover"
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
					"@container/model-menu flex w-[min(26rem,calc(100vw-16px))] flex-col p-0",
					menuClassName,
				)}>
				<ModelSelectorContent apiConfiguration={apiConfiguration} onClose={() => setOpen(false)} />
			</PopoverContent>
		</Popover>
	)
}
