import * as fs from "fs"
import * as path from "path"
import { tmpdir } from "os"

import { createVSCodeAPIMock } from "../api/create-vscode-api-mock.js"

describe("createVSCodeAPIMock env", () => {
	let tempDir: string

	beforeEach(() => {
		tempDir = fs.mkdtempSync(path.join(tmpdir(), "vscode-shim-env-test-"))
	})

	afterEach(() => {
		fs.rmSync(tempDir, { recursive: true, force: true })
	})

	function createEnv() {
		return createVSCodeAPIMock(tempDir, tempDir, undefined, { storageDir: path.join(tempDir, "storage") }).env
	}

	it("reports telemetry as disabled", () => {
		expect(createEnv().isTelemetryEnabled).toBe(false)
	})

	// The extension subscribes on activation (src/extension.ts). A missing event stopped CLI activation.
	it("accepts a telemetry change listener and returns a disposable", () => {
		const listener = vi.fn()
		const subscription = createEnv().onDidChangeTelemetryEnabled(listener)

		expect(typeof subscription.dispose).toBe("function")
		subscription.dispose()
		expect(listener).not.toHaveBeenCalled()
	})
})
