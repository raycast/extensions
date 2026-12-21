/**
 * A contact guessed from what's in front of the person: the browser tab's
 * title and address, and any text they selected. Everything here is a
 * suggestion for the Save Contact form to fill in, which they check before
 * saving.
 */

type LinkType = "website" | "linkedin" | "x" | "github"

export type ContactDraft = {
	firstName: string
	lastName: string
	email: string
	phone: string
	title: string
	link: { type: LinkType; url: string } | null
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const PHONE = /\+?\d[\d\s().-]{6,}\d/
// Two or three words, each starting with a capital: "Ada Lovelace".
const NAME = /^\p{Lu}[\p{L}'’-]+(?:\s+\p{Lu}[\p{L}'’.-]*){1,2}$/u

function linkFor(url: string | undefined): ContactDraft["link"] {
	if (!url) return null
	let parsed: URL
	try {
		parsed = new URL(url)
	} catch {
		return null
	}
	if (!/^https?:$/.test(parsed.protocol)) return null
	const host = parsed.hostname.replace(/^www\./, "")
	if (host.endsWith("linkedin.com") && parsed.pathname.startsWith("/in/")) {
		return {
			type: "linkedin",
			url: `https://www.linkedin.com${parsed.pathname}`,
		}
	}
	if (host === "x.com" || host === "twitter.com") {
		return { type: "x", url: `https://x.com${parsed.pathname}` }
	}
	if (host === "github.com") {
		return { type: "github", url: `https://github.com${parsed.pathname}` }
	}
	return { type: "website", url: parsed.origin }
}

function splitName(name: string): Pick<ContactDraft, "firstName" | "lastName"> {
	const parts = name.trim().split(/\s+/)
	return {
		firstName: parts[0] ?? "",
		lastName: parts.slice(1).join(" "),
	}
}

/**
 * The name and job title from a page title, as profile pages write them:
 * "Ada Lovelace - Head of Engines - Analytical | LinkedIn", or
 * "Ada Lovelace (@ada) / X".
 */
function fromTitle(title: string): { name: string; jobTitle: string } | null {
	const parts = title
		.replace(/\s*\|\s*LinkedIn\s*$/i, "")
		.replace(/\s*\/\s*X\s*$/i, "")
		.split(/\s+[-–|]\s+/)
		.map((part) => part.trim())
	const name = parts[0]?.replace(/\s*\(@[^)]*\)\s*$/, "").trim()
	if (!name || !NAME.test(name)) return null
	return { name, jobTitle: parts.length > 2 ? (parts[1] ?? "") : "" }
}

/**
 * Fills what it can from the selected text first (it's what the person
 * pointed at), then from the tab.
 */
export function contactFromPage(input: {
	url?: string
	title?: string
	selectedText?: string
}): ContactDraft {
	const selected = input.selectedText?.trim() ?? ""
	const email = selected.match(EMAIL)?.[0] ?? ""
	const phone = selected.match(PHONE)?.[0]?.replace(/\s+/g, " ").trim() ?? ""

	const selectedName = selected
		.split(/\r?\n/)
		.map((line) => line.trim())
		.find((line) => NAME.test(line))
	const titled = input.title ? fromTitle(input.title) : null
	const name = selectedName ?? titled?.name ?? ""
	const link = linkFor(input.url)

	return {
		...splitName(name),
		email,
		phone,
		title: selectedName ? "" : (titled?.jobTitle ?? ""),
		// Any page can be open (an inbox, a search), so an ordinary site counts
		// as theirs only when the page also named someone.
		link: link?.type === "website" && !name ? null : link,
	}
}
