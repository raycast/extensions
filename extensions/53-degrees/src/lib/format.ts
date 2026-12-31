/**
 * Numbers as the extension shows them. A deal's value comes without a
 * currency (each organization keeps its own), so values are shown as plain
 * amounts.
 */

const WHOLE = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 })
const COMPACT = new Intl.NumberFormat("en-US", {
	notation: "compact",
	maximumFractionDigits: 1,
})

/** An amount in full: "12,500". */
export function formatAmount(value: number): string {
	return WHOLE.format(value)
}

/** An amount short enough for a widget: "12.5K". */
export function formatCompact(value: number): string {
	return COMPACT.format(value)
}

/** A fraction from 0 to 1 as a whole percentage: "42%". */
export function formatPercent(fraction: number): string {
	return `${Math.round(fraction * 100)}%`
}

/** A count from one page of a list: "100+" when more pages follow. */
export function countLabel(count: number, hasMore: boolean): string {
	return hasMore ? `${count}+` : String(count)
}

/** "1 notification", "3 notifications". */
export function plural(count: number, one: string, many = `${one}s`): string {
	return `${count} ${count === 1 ? one : many}`
}
