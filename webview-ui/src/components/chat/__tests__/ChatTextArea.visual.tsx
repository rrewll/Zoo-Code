import { expect, test } from "../../../../playwright/coverage-fixture"
import { collectBoundedLayoutFailures, expectBoundedLayout } from "../../../../playwright/layout-contracts"
import { mountedStory } from "../../../../playwright/mounted-story"
import { applyVisualTheme, visualThemes } from "../../../../playwright/themes"

for (const theme of visualThemes) {
	test(`renders the production chat composer in the VS Code ${theme.name} theme`, async ({ mount, page }) => {
		const component = mountedStory(await mount("chat-text-area"))
		await applyVisualTheme(page, theme)
		// The full provider bundle leaves a bare Zod reference after gallery tree-shaking.
		await page.evaluate(() => Object.assign(globalThis, { z: undefined }))
		const story = component.getByTestId("chat-text-area-story")
		const editor = story.getByRole("textbox")
		await expect(editor).toBeVisible()
		const editorBackground = await story.evaluate((el) => getComputedStyle(el).backgroundColor)
		const card = story.locator(".zoo-composer-card")
		if (theme.name === "dark") {
			await expect(card).not.toHaveCSS("background-color", editorBackground)
		} else {
			await expect(card).toHaveCSS("background-color", editorBackground)
		}
		await expect(story.getByRole("button", { name: "Ask for approval" })).toBeVisible()
		await expect(story.getByTestId("model-control-trigger")).toBeVisible()
		await editor.blur()
		await expect(story).toHaveScreenshot(`chat-composer-resting-${theme.name}.png`)

		await editor.focus()
		await expect(editor).toBeFocused()
		await expect(story).toHaveScreenshot(`chat-composer-focus-${theme.name}.png`)
		if (theme.name === "dark") {
			await story.getByTestId("model-control-trigger").click()
			await expect(page.getByTestId("model-control-popover")).toHaveScreenshot(
				"chat-composer-model-menu-dark.png",
			)
			await page.keyboard.press("Escape")
			await story.getByTestId("composer-overflow-trigger").click()
			const menu = page.getByTestId("composer-actions-menu")
			await expect(menu).toHaveScreenshot("chat-composer-plus-menu-dark.png")
			await menu.getByRole("button", { name: "Mention a file" }).click()
			await expect(editor).toBeFocused()
			await expect(editor).toHaveValue("@")
			await expect(story.getByText("No results")).toBeVisible()
			await editor.fill("")
		}
		await expectBoundedLayout(page, story, {
			actionRows: [story.getByTestId("composer-toolbar")],
			focusedControl: editor,
		})
	})
}

test("keeps all composer menus usable in a narrow Russian sidebar", async ({ mount, page }) => {
	test.setTimeout(60_000)
	await applyVisualTheme(page, visualThemes[0])
	const story = await mount("chat-text-area", { narrowRussian: true })
	const toolbar = story.getByTestId("composer-toolbar")
	const actions = [
		["composer-overflow-trigger", "[data-testid='composer-actions-menu']"],
		["auto-approve-dropdown-trigger", "[data-testid='auto-approve-dropdown-menu']"],
		["model-control-trigger", "[data-testid='model-control-popover']"],
	] as const
	await expect(toolbar.getByTestId("model-control-trigger")).toHaveText("DeepSeek V4 Pro 0813")
	await toolbar.getByTestId("composer-overflow-trigger").click()
	const plusMenu = page.getByTestId("composer-actions-menu")
	await expect(plusMenu.getByRole("button", { name: "Mention a file" })).toBeVisible()
	await page.keyboard.press("Escape")
	await expect(plusMenu).toBeHidden()

	for (const width of [470, 320, 240]) {
		await page.setViewportSize({ width, height: 300 })
		const bounds = await toolbar.boundingBox()
		const rowLimit = width === 470 ? 46 : width === 320 ? 85 : 116
		expect(bounds?.height, `Toolbar height at ${width}px`).toBeLessThan(rowLimit)
		await expect.poll(() => toolbar.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)

		// Below 480px the mode selector collapses into the "..." menu while the unified model control stays visible.
		const narrow = width < 480
		if (narrow) {
			await expect(toolbar.getByTestId("mode-selector-trigger")).toHaveCount(0)
			await expect(toolbar.getByTestId("model-control-trigger")).toBeVisible()
			await toolbar.getByTestId("composer-more-trigger").click()
			const narrowMoreMenu = page.getByTestId("composer-more-menu")
			await expect(narrowMoreMenu.getByTestId("mode-selector-trigger")).toBeVisible()
			await page.keyboard.press("Escape")
			await expect(narrowMoreMenu).toBeHidden()
		}

		const visibleActions = actions
		for (const [triggerId, menuSelector] of visibleActions) {
			await test.step(`Open ${triggerId} at ${width}px`, async () => {
				await toolbar.getByTestId(triggerId).click({ timeout: 3500 })
			})
			const menu = page.locator(menuSelector)
			await expect(menu).toBeVisible()
			await expect.poll(() => menu.evaluate(collectBoundedLayoutFailures)).toEqual([])
			await expect
				.poll(async () => {
					const box = await menu.boundingBox()
					return box !== null && box.y >= 0 && box.y + box.height <= 301
				})
				.toBe(true)
			if (triggerId === "auto-approve-dropdown-trigger") {
				await menu.getByRole("switch").scrollIntoViewIfNeeded({ timeout: 3500 })
				await expect(menu.getByRole("switch")).toBeInViewport()
			}
			await page.keyboard.press("Escape")
			await expect(menu).toBeHidden()
		}
	}
})
