import { Clipboard } from '@raycast/api'
import { copyLink } from './copy-link'

export default async function Command() {
    await copyLink(await Clipboard.readText(), {
        title: 'No app link in the clipboard',
        message: 'Copy one first, like obsidian://open',
    })
}
