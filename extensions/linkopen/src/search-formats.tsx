import { Action, ActionPanel, Icon, Keyboard, List } from '@raycast/api'
import { useFetch } from '@raycast/utils'
import { toLink } from './link'
import { LinkForm } from './link-form'

type Format = {
    app: string
    scheme: string
    example: string
    note?: string
    docs?: string
}

export default function Command() {
    const { data, isLoading } = useFetch<{ schemes: Format[] }>('https://linkopen.app/schemes.json', {
        failureToastOptions: { title: 'Could not load app link formats' },
    })

    return (
        <List isLoading={isLoading} isShowingDetail searchBarPlaceholder="Search by app or scheme">
            {data?.schemes.map((format) => (
                <List.Item
                    key={format.app}
                    title={format.app}
                    subtitle={format.scheme}
                    keywords={[format.scheme]}
                    detail={<List.Item.Detail markdown={describe(format)} />}
                    actions={
                        <ActionPanel>
                            <Action.Push
                                title="Convert App Link"
                                icon={Icon.Link}
                                target={<LinkForm appLink={format.example} />}
                            />
                            <Action.CopyToClipboard
                                title="Copy Example"
                                content={format.example}
                                shortcut={Keyboard.Shortcut.Common.Copy}
                            />
                            {format.docs && (
                                <Action.OpenInBrowser
                                    title="Open Documentation"
                                    url={format.docs}
                                    shortcut={Keyboard.Shortcut.Common.Open}
                                />
                            )}
                        </ActionPanel>
                    }
                />
            ))}
        </List>
    )
}

function describe({ example, note }: Format) {
    const parts = ['**App link**', codeBlock(example), note, '**LinkOpen link**', codeBlock(toLink(example))]
    return parts.filter(Boolean).join('\n\n')
}

function codeBlock(text: string) {
    return ['```', text, '```'].join('\n')
}
