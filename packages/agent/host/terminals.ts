import { BaseTerminal } from "../integrations/terminal/BaseTerminal"
import type { RooTerminal, RooTerminalProvider } from "../integrations/terminal/types"

export interface TerminalFactory {
	readonly shellPath?: string
	readonly integrated: boolean
	isActiveShellCmdExe(): boolean
	getProfileShell(): string | null
	getOrCreateTerminal(cwd: string, taskId: string, provider: RooTerminalProvider): Promise<RooTerminal>
	show(terminal: RooTerminal): string | undefined
	getTerminals(busy: boolean, taskId: string): RooTerminal[]
	getBackgroundTerminals(busy: boolean): RooTerminal[]
	isProcessHot(id: number): boolean
	getUnretrievedOutput(id: number): string
	compressTerminalOutput(input: string): string
	releaseTerminalsForTask(taskId: string): void
}

export class ExecaTerminalFactory implements TerminalFactory {
	readonly integrated = false
	private readonly pool = new Map<number, RooTerminal>()
	private nextId = 1

	constructor(readonly shellPath?: string) {}

	isActiveShellCmdExe() {
		return false
	}
	getProfileShell() {
		return null
	}
	show() {
		return undefined
	}

	async getOrCreateTerminal(cwd: string, taskId: string): Promise<RooTerminal> {
		const { ExecaTerminal } = await import("../integrations/terminal/ExecaTerminal")
		const existing = this.getTerminals(false, taskId).find((t) => t.getCurrentWorkingDirectory() === cwd)
		if (existing) return existing
		const terminal = new ExecaTerminal(this.nextId++, cwd, this.shellPath)
		terminal.taskId = taskId
		this.pool.set(terminal.id, terminal)
		return terminal
	}

	getTerminals(busy: boolean, taskId: string) {
		return [...this.pool.values()].filter((t) => t.busy === busy && t.taskId === taskId)
	}

	getBackgroundTerminals(): RooTerminal[] {
		return []
	}
	isProcessHot(id: number) {
		return this.pool.get(id)?.process?.isHot ?? false
	}
	getUnretrievedOutput(id: number) {
		return this.pool.get(id)?.getUnretrievedOutput() ?? ""
	}
	compressTerminalOutput(input: string) {
		return BaseTerminal.compressTerminalOutput(input)
	}

	releaseTerminalsForTask(taskId: string) {
		for (const [id, terminal] of this.pool) {
			if (terminal.taskId !== taskId) continue
			this.pool.delete(id)
			if (terminal.busy) {
				try {
					terminal.process?.abort()
				} catch (error) {
					console.error(`Failed to abort terminal ${id}`, error)
				}
			}
		}
	}
}

let factory: TerminalFactory = new ExecaTerminalFactory()

export function setTerminalFactory(value: TerminalFactory) {
	factory = value
}
export function getTerminalFactory(): TerminalFactory {
	return factory
}
