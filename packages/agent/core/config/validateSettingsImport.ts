import { z, ZodError } from "zod"
import {
	globalSettingsSchema,
	providerSettingsWithIdSchema,
	isProviderName,
	retiredProviderIdentifiers,
	type GlobalSettings,
	type ProviderSettingsWithId,
} from "@roo-code/types"
import { providerProfilesSchema, type ProviderProfiles } from "./providerProfiles"
import { downgradeLegacyRooConfig, ROUTER_REMOVAL_IMPORT_WARNING } from "@roo-code/providers/core/config/routerRemoval"

/**
 * Sanitizes a provider config by resetting invalid/removed apiProvider values.
 * Returns the sanitized config and a warning message if the provider was invalid.
 */
function sanitizeProviderConfig(configName: string, apiConfig: unknown): { config: unknown; warning?: string } {
	if (typeof apiConfig !== "object" || apiConfig === null) {
		return { config: apiConfig }
	}

	const { config, migrated } = downgradeLegacyRooConfig(apiConfig as Record<string, unknown>)

	if (migrated) {
		return {
			config,
			warning: `Profile "${configName}": ${ROUTER_REMOVAL_IMPORT_WARNING}`,
		}
	}

	// Check if apiProvider is set and if it's still valid
	if (config.apiProvider !== undefined && !isProviderName(config.apiProvider)) {
		const invalidProvider = config.apiProvider
		// Return a new config object without the invalid apiProvider
		const { apiProvider: _apiProvider, ...restConfig } = config
		return {
			config: restConfig,
			warning: `Profile "${configName}": Invalid provider "${invalidProvider}" was removed. Please reconfigure this profile.`,
		}
	}

	return { config: apiConfig }
}

const globalSettingsShape = globalSettingsSchema.shape as Record<keyof GlobalSettings, z.ZodTypeAny>

function formatZodIssues(error: ZodError): string {
	return error.issues.map((issue) => `[${issue.path.join(".") || "value"}]: ${issue.message}`).join(", ")
}

function sanitizeGlobalSettings(rawGlobalSettings: unknown): {
	sanitizedGlobalSettings: GlobalSettings
	warnings: string[]
} {
	const warnings: string[] = []
	const sanitizedGlobalSettings: Record<string, unknown> = {}

	if (typeof rawGlobalSettings === "undefined") {
		return { sanitizedGlobalSettings: sanitizedGlobalSettings as GlobalSettings, warnings }
	}

	if (typeof rawGlobalSettings !== "object" || rawGlobalSettings === null || Array.isArray(rawGlobalSettings)) {
		warnings.push(
			`Setting "globalSettings" was skipped: Expected object, received ${Array.isArray(rawGlobalSettings) ? "array" : typeof rawGlobalSettings}.`,
		)
		return { sanitizedGlobalSettings: sanitizedGlobalSettings as GlobalSettings, warnings }
	}

	for (const [key, rawValue] of Object.entries(rawGlobalSettings)) {
		const path = `globalSettings.${key}`

		// The schema accepts this key, so without this branch the import reports
		// success and stores a value the enforcement path never reads: the gate is
		// read from VS Code user settings only.
		if (key === "workspaceCommandListsEnabled") {
			warnings.push(
				`Setting "${path}" was skipped: The workspace command-list gate applies only from VS Code user settings, not from an imported file.`,
			)
			continue
		}

		const schema = globalSettingsShape[key as keyof GlobalSettings]

		if (!schema) {
			warnings.push(`Setting "${path}" was skipped: Unknown setting.`)
			continue
		}

		let valueToValidate = rawValue

		if (key === "imageGenerationProvider" && rawValue === retiredProviderIdentifiers.roo) {
			warnings.push(`Setting "${path}" used unsupported value "roo" and was cleared during import.`)
			valueToValidate = undefined
		}

		const result = schema.safeParse(valueToValidate)
		if (result.success) {
			sanitizedGlobalSettings[key] = result.data
		} else {
			warnings.push(`Setting "${path}" was skipped: ${formatZodIssues(result.error)}`)
		}
	}

	return { sanitizedGlobalSettings: sanitizedGlobalSettings as GlobalSettings, warnings }
}

export function validateSettingsImport(rawData: unknown, previousProviderProfiles: ProviderProfiles) {
	// Use a lenient schema that accepts any apiConfigs, then validate each individually
	const lenientProviderProfilesSchema = providerProfilesSchema.extend({
		apiConfigs: z.record(z.string(), z.any()),
	})

	const lenientSchema = z.object({
		providerProfiles: lenientProviderProfilesSchema,
		globalSettings: z.unknown().optional(),
	})

	const { providerProfiles: rawProviderProfiles, globalSettings: rawGlobalSettings } = lenientSchema.parse(rawData)

	// Track warnings for profiles that had issues
	const warnings: string[] = []
	const validApiConfigs: Record<string, ProviderSettingsWithId> = {}

	// Process each apiConfig individually with sanitization
	for (const [configName, rawConfig] of Object.entries(rawProviderProfiles.apiConfigs)) {
		// First sanitize to handle invalid apiProvider values
		const { config: sanitizedConfig, warning } = sanitizeProviderConfig(configName, rawConfig)
		if (warning) {
			warnings.push(warning)
		}

		// Then validate the sanitized config
		const result = providerSettingsWithIdSchema.safeParse(sanitizedConfig)
		if (result.success) {
			validApiConfigs[configName] = result.data
		} else {
			// Profile is completely invalid - skip it
			const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")
			warnings.push(`Profile "${configName}" was skipped: ${issues}`)
		}
	}

	// If no valid configs were imported and there were issues, report them
	if (Object.keys(validApiConfigs).length === 0 && warnings.length > 0) {
		return {
			success: false as const,
			error: `No valid profiles could be imported:\n${warnings.join("\n")}`,
		}
	}

	// Determine the currentApiConfigName:
	// 1. If the imported currentApiConfigName exists in validApiConfigs, use it
	// 2. Otherwise, fall back to the first valid imported profile
	// 3. If no valid profiles were imported, keep the previous currentApiConfigName
	let currentApiConfigName = rawProviderProfiles.currentApiConfigName
	const validProfileNames = Object.keys(validApiConfigs)
	if (!validApiConfigs[currentApiConfigName]) {
		if (validProfileNames.length > 0) {
			currentApiConfigName = validProfileNames[0]
			warnings.push(
				`Profile "${rawProviderProfiles.currentApiConfigName}" was not available; defaulting to "${currentApiConfigName}".`,
			)
		} else {
			// No valid imported profiles; keep the existing currentApiConfigName
			currentApiConfigName = previousProviderProfiles.currentApiConfigName
		}
	}

	const providerProfiles = {
		currentApiConfigName,
		apiConfigs: {
			...previousProviderProfiles.apiConfigs,
			...validApiConfigs,
		},
		modeApiConfigs: {
			...previousProviderProfiles.modeApiConfigs,
			...rawProviderProfiles.modeApiConfigs,
		},
	}

	const { sanitizedGlobalSettings, warnings: globalSettingsWarnings } = sanitizeGlobalSettings(rawGlobalSettings)
	warnings.push(...globalSettingsWarnings)

	return { success: true as const, providerProfiles, sanitizedGlobalSettings, warnings }
}
