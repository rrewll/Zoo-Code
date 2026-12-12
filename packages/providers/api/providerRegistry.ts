import type { ApiHandlerOptions } from "../shared/api"
import type { ApiHandler } from "./index"

type ProviderConstructor = new (options: ApiHandlerOptions) => ApiHandler

export class ProviderRegistry {
	private readonly providers = new Map<string, ProviderConstructor>()

	register(id: string, provider: ProviderConstructor): void {
		this.providers.set(id, provider)
	}

	create(id: string, options: ApiHandlerOptions): ApiHandler {
		const Provider = this.providers.get(id)
		if (!Provider) {
			throw new Error(`The current host does not support provider "${id}".`)
		}
		return new Provider(options)
	}
}

export const providerRegistry = new ProviderRegistry()
