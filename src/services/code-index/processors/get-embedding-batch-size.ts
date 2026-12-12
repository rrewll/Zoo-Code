import { getHost } from "@roo-code/providers/host"
import { Package } from "@roo-code/providers/shared/package"
import { BATCH_SEGMENT_THRESHOLD } from "../constants"

export function getEmbeddingBatchSize(): number {
	try {
		return getHost().config.get<number>(Package.name, "codeIndex.embeddingBatchSize", BATCH_SEGMENT_THRESHOLD)
	} catch (error) {
		console.warn(
			`[getEmbeddingBatchSize] Failed to read codeIndex.embeddingBatchSize; using default ${BATCH_SEGMENT_THRESHOLD}.`,
			error,
		)
		return BATCH_SEGMENT_THRESHOLD
	}
}
