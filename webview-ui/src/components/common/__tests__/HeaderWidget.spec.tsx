import { fireEvent, renderWithExtensionState, screen } from "@/utils/test-utils"
import { vscode } from "@src/utils/vscode"

import { HeaderWidget } from "../HeaderWidget"

vi.mock("@src/utils/vscode", () => ({
	vscode: {
		postMessage: vi.fn(),
	},
}))

vi.mock("@src/i18n/TranslationContext", () => ({
	useAppTranslation: () => ({ t: (key: string) => key }),
}))

describe("HeaderWidget", () => {
	beforeEach(() => {
		vi.clearAllMocks()
	})

	it("renders the title and optional back button", () => {
		const onBack = vi.fn()
		renderWithExtensionState(<HeaderWidget title="My title" showBack onBack={onBack} />)

		expect(screen.getByText("My title")).toBeInTheDocument()
		fireEvent.click(screen.getByTestId("header-widget-back"))
		expect(onBack).toHaveBeenCalledTimes(1)
	})

	it("omits the back button when showBack is false", () => {
		renderWithExtensionState(<HeaderWidget title="My title" />)

		expect(screen.queryByTestId("header-widget-back")).not.toBeInTheDocument()
	})

	it("posts the shared menu button actions", () => {
		const windowPostMessage = vi.spyOn(window, "postMessage")
		renderWithExtensionState(<HeaderWidget title="My title" />)

		fireEvent.click(screen.getByTestId("header-widget-new-task"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "newTaskButtonClicked" })

		fireEvent.click(screen.getByTestId("header-widget-settings"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "switchTab", tab: "settings" })

		fireEvent.click(screen.getByTestId("header-widget-marketplace"))
		expect(windowPostMessage).toHaveBeenCalledWith({ type: "action", action: "marketplaceButtonClicked" }, "*")
	})

	it("puts history and open in editor into the more menu", () => {
		renderWithExtensionState(<HeaderWidget title="My title" />)

		expect(screen.queryByTestId("header-widget-history")).not.toBeInTheDocument()
		expect(screen.queryByTestId("header-widget-open-in-editor")).not.toBeInTheDocument()

		fireEvent.click(screen.getByTestId("header-widget-more"))
		fireEvent.click(screen.getByTestId("header-widget-history"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "switchTab", tab: "history" })
		expect(screen.queryByTestId("header-widget-history")).not.toBeInTheDocument()

		fireEvent.click(screen.getByTestId("header-widget-more"))
		fireEvent.click(screen.getByTestId("header-widget-open-in-editor"))
		expect(vscode.postMessage).toHaveBeenCalledWith({ type: "popoutButtonClicked" })
	})

	it("closes the more menu on an outside click and on Escape", () => {
		renderWithExtensionState(<HeaderWidget title="My title" />)

		fireEvent.click(screen.getByTestId("header-widget-more"))
		expect(screen.getByTestId("header-widget-history")).toBeInTheDocument()
		fireEvent.mouseDown(document.body)
		expect(screen.queryByTestId("header-widget-history")).not.toBeInTheDocument()

		fireEvent.click(screen.getByTestId("header-widget-more"))
		expect(screen.getByTestId("header-widget-history")).toBeInTheDocument()
		fireEvent.keyDown(document, { key: "Escape" })
		expect(screen.queryByTestId("header-widget-history")).not.toBeInTheDocument()
	})

	it("moves title buttons that do not fit into the more menu", () => {
		const clientWidth = vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(120)
		try {
			renderWithExtensionState(<HeaderWidget title="My title" />)

			expect(screen.getByTestId("header-widget-new-task")).toBeInTheDocument()
			expect(screen.queryByTestId("header-widget-settings")).not.toBeInTheDocument()

			fireEvent.click(screen.getByTestId("header-widget-more"))
			fireEvent.click(screen.getByTestId("header-widget-settings"))
			expect(vscode.postMessage).toHaveBeenCalledWith({ type: "switchTab", tab: "settings" })
		} finally {
			clientWidth.mockRestore()
		}
	})

	it("moves the shared navigation buttons into the more menu when compact", () => {
		renderWithExtensionState(<HeaderWidget title="My title" compact />)

		expect(screen.queryByTestId("header-widget-new-task")).not.toBeInTheDocument()
		expect(screen.queryByTestId("header-widget-marketplace")).not.toBeInTheDocument()
		expect(screen.queryByTestId("header-widget-settings")).not.toBeInTheDocument()

		fireEvent.click(screen.getByTestId("header-widget-more"))
		expect(screen.getByTestId("header-widget-new-task")).toBeInTheDocument()
		expect(screen.getByTestId("header-widget-marketplace")).toBeInTheDocument()
		expect(screen.getByTestId("header-widget-settings")).toBeInTheDocument()
	})

	it("shows the bottom border by default", () => {
		renderWithExtensionState(<HeaderWidget title="My title" />)

		expect(screen.getByTestId("header-widget")).toHaveClass("border-vscode-panel-border")
	})

	it("hides the bottom border when showBorder is false", () => {
		renderWithExtensionState(<HeaderWidget title="My title" showBorder={false} />)

		expect(screen.getByTestId("header-widget")).toHaveClass("border-transparent")
	})

	it("renders the account badge", () => {
		renderWithExtensionState(<HeaderWidget title="My title" />, {
			state: { zooCodeIsAuthenticated: true, zooCodeUserEmail: "user@example.com" },
		})

		expect(screen.getByTitle("chat:zooCodeAuth.accountTitle")).toBeInTheDocument()
	})
})
