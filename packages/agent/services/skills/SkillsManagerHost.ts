import type { ModeConfig } from "@roo-code/types"

/**
 * The host of the skills manager. The manager gets the working directory and
 * the custom modes through this interface only.
 *
 * In the VS Code extension, `ClineProvider` implements it.
 */
export interface SkillsManagerHost {
	/** The working directory. The project skills are below it. */
	readonly cwd: string
	readonly customModesManager: {
		getCustomModes(): Promise<ModeConfig[]>
	}
}
