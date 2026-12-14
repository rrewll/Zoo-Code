import React from "react"

import type { ProviderUsageSummary } from "@roo-code/types"

import { cn } from "@/lib/utils"
import { useAppTranslation } from "@/i18n/TranslationContext"

const formatResetRemaining = (
	t: (key: string, options?: Record<string, unknown>) => string,
	resetAtMs?: number,
	resetText?: string,
): string | undefined => {
	if (resetText) return resetText
	if (!resetAtMs) return undefined
	const diffMs = resetAtMs - Date.now()
	if (diffMs <= 0) return t("chat:modelSelector.resetSoon")

	const totalMinutes = Math.max(1, Math.floor(diffMs / 60_000))
	const days = Math.floor(totalMinutes / 1440)
	const hours = Math.floor((totalMinutes % 1440) / 60)
	const minutes = totalMinutes % 60

	if (days > 0) return t("chat:modelSelector.resetInDaysHours", { days, hours })
	if (hours > 0) return t("chat:modelSelector.resetInHoursMinutes", { hours, minutes })
	return t("chat:modelSelector.resetInMinutes", { minutes })
}

export function UsageRing({ percent }: { percent: number }) {
	const clamped = Math.max(0, Math.min(100, percent))
	const radius = 6
	const circumference = 2 * Math.PI * radius
	const strokeDashoffset = circumference * (1 - clamped / 100)
	const strokeColor =
		clamped >= 50
			? "var(--vscode-charts-green, #3fb950)"
			: clamped >= 20
				? "var(--vscode-charts-yellow, #d29922)"
				: "var(--vscode-charts-red, #f85149)"

	return (
		<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className="shrink-0 -rotate-90">
			<circle cx="8" cy="8" r={radius} fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
			<circle
				cx="8"
				cy="8"
				r={radius}
				fill="none"
				stroke={strokeColor}
				strokeWidth="2"
				strokeDasharray={circumference}
				strokeDashoffset={strokeDashoffset}
				strokeLinecap="round"
			/>
		</svg>
	)
}

interface ProviderUsageDetailsProps {
	usage: ProviderUsageSummary
	className?: string
}

/** Renders the provider rate limits shared by the model selector and the unified model control. */
export const ProviderUsageDetails: React.FC<ProviderUsageDetailsProps> = ({ usage, className }) => {
	const { t } = useAppTranslation()

	return (
		<div className={cn("space-y-2", className)}>
			{usage.title && <div className="font-medium text-vscode-foreground truncate">{usage.title}</div>}
			{usage.limits.map((item) => {
				const resetLabel = formatResetRemaining(t, item.resetAtMs, item.resetText)
				return (
					<div key={item.id} className="flex items-center justify-between gap-3">
						<div className="min-w-0">
							<div className="text-vscode-foreground truncate">{item.label}</div>
							{resetLabel && (
								<div className="text-[11px] text-vscode-descriptionForeground truncate">
									{resetLabel}
								</div>
							)}
						</div>
						<div className="flex items-center gap-1.5 shrink-0 tabular-nums text-vscode-foreground">
							<span>{item.valueText}</span>
							{typeof item.remainingPercent === "number" && <UsageRing percent={item.remainingPercent} />}
						</div>
					</div>
				)
			})}
		</div>
	)
}
