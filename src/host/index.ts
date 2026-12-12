import type { Disposable, Host } from "@roo-code/host"

export type {
	CancellationSignal,
	ConfigReader,
	DiagnosticsProvider,
	ReadProblems,
	UrlOpener,
	Disposable,
	FileWatcher,
	FileWatcherFactory,
	Host,
	HostEnvironment,
	HostStorage,
	Notifier,
	Progress,
	ProgressOptions,
	RelativeWatchPattern,
	SecretStore,
	StateStore,
	WatchPattern,
	WorkspaceAccess,
	WorkspaceFolder,
} from "@roo-code/host"

export const noDiagnostics: import("@roo-code/host").DiagnosticsProvider = {
	problems: async () => "",
	trackNewErrors: () => async () => "",
}

/**
 * The host registry. Extension activation sets the host before it creates a
 * task. Leaf utilities with many callers read the host here, so their
 * signatures do not change.
 *
 * This registry is temporary. A later CLI v2 phase gives the host to the agent
 * directly and removes the registry. See docs/architecture/cli-v2-plan.md.
 */
// Keep the host on globalThis, not in a module variable. Each copy of this
// module (for example, after vi.resetModules() in a test) then sees the same host.
const HOST_KEY = Symbol.for("zoo-code.host")

type HostGlobal = typeof globalThis & { [HOST_KEY]?: Host }

const hostGlobal = globalThis as HostGlobal

export function setHost(host: Host): void {
	hostGlobal[HOST_KEY] = host
}

export function getHost(): Host {
	const host = hostGlobal[HOST_KEY]
	if (!host) {
		throw new Error("The host is not set. Call setHost() before the agent code runs.")
	}

	return host
}

/** Removes the host. Only tests use this. */
export function clearHost(): void {
	delete hostGlobal[HOST_KEY]
}

/**
 * Makes one disposable from many. Its dispose() disposes each item in order,
 * as `vscode.Disposable.from` does.
 */
export function combineDisposables(...items: Disposable[]): Disposable {
	return {
		dispose: () => {
			for (const item of items) {
				item.dispose()
			}
		},
	}
}
