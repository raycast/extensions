import { getSelectedText } from '@raycast/api'
import { copyLink } from './copy-link'

export default async function Command() {
    // Rejects when nothing is selected
    const text = await getSelectedText().catch(() => undefined)

    await copyLink(text, {
        title: 'No app link selected',
        message: 'Select one first, like obsidian://open',
    })
}
