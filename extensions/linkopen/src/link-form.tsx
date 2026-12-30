import { Action, ActionPanel, Clipboard, Form, Icon, showHUD } from '@raycast/api'
import { useForm } from '@raycast/utils'
import { toLink } from './link'

type Values = {
    appLink: string
    mode: string
}

export function LinkForm({ appLink = '' }: { appLink?: string }) {
    const { handleSubmit, itemProps, values } = useForm<Values>({
        initialValues: { appLink, mode: 'auto' },
        validation: { appLink: (value) => convert(value).error },
        async onSubmit({ appLink, mode }) {
            await Clipboard.copy(toLink(appLink, mode === 'auto'))
            await showHUD('Copied LinkOpen Link')
        },
    })

    return (
        <Form
            actions={
                <ActionPanel>
                    <Action.SubmitForm title="Copy LinkOpen Link" icon={Icon.Clipboard} onSubmit={handleSubmit} />
                </ActionPanel>
            }
        >
            <Form.TextField
                title="App Link"
                placeholder="obsidian://open?vault=Notes&file=Inbox"
                {...itemProps.appLink}
            />
            <Form.Dropdown
                title="When Opened"
                info="Links to websites always show the button first."
                {...itemProps.mode}
            >
                <Form.Dropdown.Item value="auto" title="Open the app right away" icon={Icon.Bolt} />
                <Form.Dropdown.Item value="manual" title="Show an Open link button first" icon={Icon.Mouse} />
            </Form.Dropdown>
            <Form.Description
                title="LinkOpen Link"
                text={convert(values.appLink, values.mode === 'auto').link ?? 'Enter an app link to see its web link.'}
            />
        </Form>
    )
}

function convert(appLink = '', auto = true): { link?: string; error?: string } {
    try {
        return { link: toLink(appLink, auto) }
    } catch (error) {
        return { error: (error as Error).message }
    }
}
