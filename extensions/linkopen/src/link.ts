import { isBlockedUrl, makeLink } from 'linkopen'

// One line that starts with a scheme other than http: or https:. A link with spaces needs a ://, so
// "Note: buy milk" isn't one. The PopClip extension uses the same rule.
const APP_LINK = /^(?!https?:)[a-z][a-z0-9+.-]*:(?:\/\/.+|\S+)$/i

// The clipboard and the selection can hold any text. linkopen.app makes a link from anything that
// starts with a scheme, so check that it looks like an app link first.
export function isAppLink(text: string | undefined): text is string {
    const url = text?.trim() ?? ''
    return APP_LINK.test(url) && !isBlockedUrl(url)
}

// The link linkopen.app makes. auto links open the app right away, the others show an Open link button
// first. Throws when linkopen.app would refuse the app link.
export function toLink(appLink: string, auto = true) {
    return makeLink(appLink.trim(), { auto })
}
