import { render, screen, fireEvent, within } from "@/utils/test-utils"
import { providerIdentifiers, type ProviderSettings } from "@roo-code/types"

import { vscode } from "@/utils/vscode"

import { ModelControl } from "../ModelControl"

vi.mock("@/utils/vscode", () => ({
	vscode: {
		postMessage: vi.fn(),
	},
}))

const extensionState = vi.hoisted(() => ({
	currentApiConfigName: "Default",
	listApiConfigMeta: [
		{ id: "default", name: "Default", modelId: "claude-sonnet-4-5" },
		{ id: "work", name: "Work", modelId: "claude-opus-4-6" },
	],
	pinnedApiConfigs: {} as Record<string, boolean>,
	togglePinnedApiConfig: vi.fn(),
	lockApiConfigAcrossModes: false,
	organizationAllowList: { allowAll: true, providers: {} },
	pinnedModels: {} as Record<string, boolean>,
	togglePinnedModel: vi.fn(),
	cwd: "/test/workspace",
	codebaseIndexConfig: undefined,
	codebaseIndexModels: undefined,
	apiConfiguration: {
		apiModelId: "claude-sonnet-4-5",
	} as ProviderSettings,
	platform: "darwin",
	arch: "arm64",
}))

vi.mock("@/context/ExtensionStateContext", () => ({
	useExtensionState: () => extensionState,
}))

vi.mock("@/i18n/TranslationContext", () => ({
	useAppTranslation: () => ({
		t: (key: string) => key,
	}),
}))

const selectedModel = vi.hoisted(() => ({
	id: "claude-sonnet-4-5",
	info: {
		displayName: "Claude Sonnet 4.5",
		supportsReasoningEffort: ["low", "high"],
	},
}))

vi.mock("@/components/ui/hooks/useSelectedModel", () => ({
	useSelectedModel: () => selectedModel,
}))

const providerUsage = vi.hoisted(() => ({ value: undefined as unknown }))
vi.mock("@/components/ui/hooks/useProviderUsage", () => ({
	useProviderUsage: () => ({ data: providerUsage.value }),
}))

vi.mock("@/components/ui/hooks/useRouterModels", () => ({
	useRouterModels: () => ({ data: undefined, isLoading: false }),
}))

vi.mock("@/components/ui/hooks/useRooPortal", () => ({
	useRooPortal: () => document.body,
}))

const mockPostMessage = vscode.postMessage as ReturnType<typeof vi.fn>

const apiConfiguration: ProviderSettings = {
	apiProvider: providerIdentifiers.anthropic,
	apiModelId: "claude-sonnet-4-5",
}

const renderControl = (props: Partial<React.ComponentProps<typeof ModelControl>> = {}) =>
	render(<ModelControl apiConfiguration={apiConfiguration} {...props} />)

const openControl = () => {
	fireEvent.click(screen.getByTestId("model-control-trigger"))
	return screen.getByTestId("model-control-popover")
}

describe("ModelControl", () => {
	beforeEach(() => {
		vi.clearAllMocks()
		providerUsage.value = undefined
		extensionState.currentApiConfigName = "Default"
		extensionState.listApiConfigMeta = [
			{ id: "default", name: "Default", modelId: "claude-sonnet-4-5" },
			{ id: "work", name: "Work", modelId: "claude-opus-4-6" },
		]
		extensionState.apiConfiguration = {
			apiProvider: providerIdentifiers.anthropic,
			apiModelId: "claude-sonnet-4-5",
		}
	})

	test("shows the selected model on the trigger and opens the unified popover with every control", () => {
		renderControl()

		const trigger = screen.getByTestId("model-control-trigger")
		expect(trigger).toHaveTextContent("Claude Sonnet 4.5")
		expect(trigger.querySelector('[data-provider="anthropic"] svg')).toBeInTheDocument()

		const popover = openControl()
		expect(within(popover).getByText("chat:modelSelector.profile")).toBeInTheDocument()
		expect(within(popover).getByText("settings:codeIndex.modelLabel")).toBeInTheDocument()
		expect(within(popover).getByText("chat:modelSelector.effortTitle")).toBeInTheDocument()
		expect(within(popover).getByText("settings:codeIndex.title")).toBeInTheDocument()

		expect(within(popover).getByTestId("dropdown-trigger")).toHaveTextContent("Default")
		expect(within(popover).getByTestId("model-selector-trigger")).toHaveTextContent("Claude Sonnet 4.5")
		expect(within(popover).getByTestId("reasoning-effort-selector-trigger")).toBeInTheDocument()
		expect(within(popover).getByTestId("indexing-status-row")).toBeInTheDocument()
		expect(within(popover).queryByTestId("model-control-usage")).not.toBeInTheDocument()
	})

	test("renders provider usage when the provider reports limits", () => {
		providerUsage.value = {
			provider: providerIdentifiers.openrouter,
			title: "Credits",
			limits: [{ id: "daily", label: "Daily", valueText: "5 / 10", remainingPercent: 50 }],
		}

		renderControl()
		openControl()

		const usage = screen.getByTestId("model-control-usage")
		expect(usage).toHaveTextContent("chat:modelSelector.usage")
		expect(usage).toHaveTextContent("Credits")
		expect(usage).toHaveTextContent("Daily")
		expect(usage).toHaveTextContent("5 / 10")
	})

	test("opens the profile chooser from the profile row and posts the selected profile", () => {
		renderControl()
		openControl()

		fireEvent.click(screen.getByTestId("dropdown-trigger"))
		fireEvent.click(screen.getByText("Work"))

		expect(mockPostMessage).toHaveBeenCalledWith({ type: "loadApiConfigurationById", text: "work" })
	})

	test("opens the model chooser from the model row", () => {
		renderControl()
		openControl()

		fireEvent.click(screen.getByTestId("model-selector-trigger"))

		expect(screen.getByTestId("model-selector-popover")).toBeInTheDocument()
		expect(screen.getAllByTestId("model-selector-name").length).toBeGreaterThan(0)
	})

	test("opens the reasoning effort choices from the reasoning row", () => {
		renderControl()
		openControl()

		fireEvent.click(screen.getByTestId("reasoning-effort-selector-trigger"))

		expect(screen.getByTestId("reasoning-effort-option-low")).toBeInTheDocument()
		expect(screen.getByTestId("reasoning-effort-option-high")).toBeInTheDocument()
	})

	test("opens the codebase indexing configuration from the code indexing row", () => {
		renderControl()
		openControl()

		fireEvent.click(screen.getByTestId("indexing-status-row"))

		expect(screen.getByText("settings:codeIndex.enableLabel")).toBeInTheDocument()
	})

	test("hides the codebase indexing row when code indexing is disabled", () => {
		renderControl({ showCodeIndex: false })
		openControl()

		expect(screen.queryByTestId("indexing-status-row")).not.toBeInTheDocument()
	})

	test("renders only the model icon when compact", () => {
		renderControl({ compact: true })

		const trigger = screen.getByTestId("model-control-trigger")
		expect(trigger).not.toHaveTextContent("Claude Sonnet 4.5")
		expect(trigger.querySelector('[data-provider="anthropic"] svg')).toBeInTheDocument()
	})
})
