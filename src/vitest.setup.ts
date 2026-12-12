import nock from "nock"

import "@roo-code/agent/utils/path" // Import to enable String.prototype.toPosix().
import { setHost } from "@roo-code/providers/host"
import { createVscodeHost, type VscodeApi } from "./host/vscode"

// Disable network requests by default for all tests.
nock.disableNetConnect()

export function allowNetConnect(host?: string | RegExp) {
	if (host) {
		nock.enableNetConnect(host)
	} else {
		nock.enableNetConnect()
	}
}

// Global mocks that many tests expect.
global.structuredClone = global.structuredClone || (<T>(obj: T): T => JSON.parse(JSON.stringify(obj)) as T)

// Set the VS Code host, as extension activation does. Some test files create
// providers when they load, so set a host on the shared "vscode" mock now.
setHost(createVscodeHost(await import("vscode")))

// Before each test, set the host on the "vscode" mock of the current test file,
// so tests that stub vscode values keep their behavior. Get the mock only once
// for each file: after vi.resetModules(), a new import gives a new mock
// instance, but the test file still changes the first one. A test can call
// setHost(createTestHost(...)) to replace this host.
let testFileVscode: VscodeApi | undefined

beforeEach(async () => {
	testFileVscode ??= await import("vscode")
	setHost(createVscodeHost(testFileVscode))
})
