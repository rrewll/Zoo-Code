import { type HostStorage } from "../host"
import { getSettingsDirectoryPath } from "./storage"

export async function ensureSettingsDirectoryExists(context: HostStorage): Promise<string> {
	// getSettingsDirectoryPath already handles the custom storage path setting
	return await getSettingsDirectoryPath(context.globalStorageUri.fsPath)
}
