import { Clipboard, showHUD, showToast, Toast } from '@raycast/api'
import { isAppLink, toLink } from './link'

// Copies the LinkOpen link for the app link in the text, or says why it can't
export async function copyLink(text: string | undefined, problem: { title: string; message: string }) {
    if (!isAppLink(text)) {
        await showToast({ style: Toast.Style.Failure, ...problem })
        return
    }

    await Clipboard.copy(toLink(text))
    await showHUD('Copied LinkOpen Link')
}
