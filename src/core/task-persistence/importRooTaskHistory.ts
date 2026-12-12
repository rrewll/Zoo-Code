import * as path from "path"
import { getHost } from "@roo-code/providers/host"
import { Package } from "@roo-code/providers/shared/package"
import { getStorageBasePath } from "@roo-code/providers/utils/storage"
import {
	dedupePaths,
	importRooTaskHistory as copyHistory,
	type RooHistoryImportPaths,
	type RooHistoryImportProgress,
} from "@roo-code/agent/core/task-persistence/importRooTaskHistory"
export {
	isConcurrentDestinationClaimError,
	type RooHistoryImportPaths,
	type RooHistoryImportProgress,
	type RooHistoryImportResult,
} from "@roo-code/agent/core/task-persistence/importRooTaskHistory"

const ROO_EXTENSION_DOMAIN = "RooVeterinaryInc.roo-cline"
const ROO_STORAGE_DIRECTORY = ROO_EXTENSION_DOMAIN.toLowerCase()
const ROO_CONFIGURATION_SECTION = "roo-cline"
const getConfiguredCustomStoragePath = (configurationSection: string) => {
	try {
		const configuredPath = getHost().config.get<string>(configurationSection, "customStoragePath", "").trim()
		return configuredPath || undefined
	} catch {
		return undefined
	}
}

export const resolveRooHistoryImportPaths = async (globalStoragePath: string): Promise<RooHistoryImportPaths> => {
	const zooExtensionDomain = `${Package.publisher}.${Package.name}`
	const zooStorageRoot = await getStorageBasePath(globalStoragePath)
	const rooDefaultStorageRoot = path.join(path.dirname(globalStoragePath), ROO_STORAGE_DIRECTORY)
	const rooCustomStorageRoot = getConfiguredCustomStoragePath(ROO_CONFIGURATION_SECTION)

	return {
		rooExtensionDomain: ROO_EXTENSION_DOMAIN,
		zooExtensionDomain,
		rooStorageRoots: dedupePaths([rooDefaultStorageRoot, ...(rooCustomStorageRoot ? [rooCustomStorageRoot] : [])]),
		zooStorageRoot,
	}
}

export const importRooTaskHistory = async (
	globalStoragePath: string,
	onProgress?: (progress: RooHistoryImportProgress) => Promise<void> | void,
) => copyHistory(await resolveRooHistoryImportPaths(globalStoragePath), onProgress)
