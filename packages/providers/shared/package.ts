// The extension build supplies its own identity. Other hosts can set these values at startup.
export const Package = {
	publisher: process.env.PKG_PUBLISHER || "ZooCodeOrganization",
	name: process.env.PKG_NAME || "zoo-code",
	version: process.env.PKG_VERSION || "0.0.0",
	outputChannel: process.env.PKG_OUTPUT_CHANNEL || "Zoo-Code",
	releaseChannel: process.env.PKG_RELEASE_CHANNEL || "stable",
	sha: process.env.PKG_SHA,
} as const
