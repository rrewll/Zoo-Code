import { type HostStorage } from "@roo-code/providers/host"
import { getSettingsDirectoryPath } from "@roo-code/providers/utils/storage"

export async function ensureSettingsDirectoryExists(context: HostStorage): Promise<string> {
	// getSettingsDirectoryPath already handles the custom storage path setting
	return await getSettingsDirectoryPath(context.globalStorageUri.fsPath)
}
