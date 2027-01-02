import { Action, ActionPanel, closeMainWindow, Icon, LaunchProps, List, PopToRootType, showHUD } from '@raycast/api'
import { usePromise } from '@raycast/utils'
import { useState } from 'react'

import { applyConversion, type Arguments, keyMaps, type PickerContext, readInput, short, usableLayouts } from './common'
import { convert, detectSource, targetOrder } from './convert'
import { currentLayout } from './helper'
import { loadAliases, loadRecent, loadTargets } from './state'

// Lets focus return to the user's app before switching, so macOS applies the new layout to that app, not Raycast.
const FOCUS_DELAY_MS = 150

async function load(argText?: string, context?: PickerContext) {
  const layouts = await usableLayouts()
  const text = await readInput(argText)
  const maps = await keyMaps(layouts)
  const ids = layouts.map((l) => l.id)
  const known = (id?: string) => (id && ids.includes(id) ? id : undefined)
  // Opened by Fix It: use what it detected (with Raycast in front, the active layout is not the user's).
  const activeId = await currentLayout()
  return {
    text,
    layouts,
    maps,
    detectedId: known(context?.detectedId) ?? detectSource(text, maps, activeId),
    sourceId: known(context?.sourceId) ?? detectSource(text, maps, activeId, await loadAliases()),
    remembered: await loadTargets(),
    recent: await loadRecent(),
  }
}

export default function Command(props: LaunchProps<{ arguments: Arguments; launchContext?: PickerContext }>) {
  const { data, isLoading, error } = usePromise(load, [props.arguments.text, props.launchContext])
  const [chosenSource, setChosenSource] = useState<string>()

  if (error) {
    return (
      <List>
        <List.EmptyView icon={Icon.Warning} title="Oops failed" description={error.message} />
      </List>
    )
  }
  if (!data) return <List isLoading={isLoading} />
  if (!data.text.trim()) {
    return (
      <List>
        <List.EmptyView icon={Icon.Text} title="Nothing to convert" description="Select text or copy it first." />
      </List>
    )
  }

  const { text, layouts, maps, remembered, recent } = data
  const sourceId = chosenSource ?? data.sourceId
  const nameOf = (id: string) => layouts.find((l) => l.id === id)?.name ?? id
  const mapOf = (id: string) => maps.find((m) => m.id === id)!.map
  const order = targetOrder(
    sourceId,
    maps.map((m) => m.id),
    remembered[sourceId],
    recent,
  )
  const rows = order
    .map((id) => ({ id, result: convert(text, mapOf(sourceId), mapOf(id)) }))
    .filter((row) => row.result !== text)

  async function choose(targetId: string, result: string) {
    // Close first: switching while Raycast is in front can be undone when focus returns to the user's app.
    // Suspended keeps this command alive until everything is saved; the HUD then dismisses it for good.
    await closeMainWindow({ popToRootType: PopToRootType.Suspended })
    await new Promise((resolve) => setTimeout(resolve, FOCUS_DELAY_MS))
    let message: string
    try {
      await applyConversion({ input: text, result, detectedId: data!.detectedId, sourceId, targetId, order })
      message = `Copied “${short(result)}” · ${nameOf(targetId)}`
    } catch (e) {
      message = `Oops failed: ${e instanceof Error ? e.message : String(e)}`
    }
    await showHUD(message, { popToRootType: PopToRootType.Immediate })
  }

  const sourceMenu = (
    <ActionPanel.Submenu title="Typed in…" icon={Icon.Keyboard} shortcut={{ modifiers: ['cmd'], key: 't' }}>
      {layouts.map((l) => (
        <Action
          key={l.id}
          title={l.name}
          icon={l.id === sourceId ? Icon.CheckCircle : Icon.Circle}
          onAction={() => setChosenSource(l.id)}
        />
      ))}
    </ActionPanel.Submenu>
  )

  return (
    <List searchBarPlaceholder="Filter layouts" navigationTitle={`Typed in ${nameOf(sourceId)}`}>
      <List.EmptyView
        icon={Icon.Text}
        title="No layout changes this text"
        description={`Typed in ${nameOf(sourceId)}? Press ⌘T to pick another source layout.`}
        actions={<ActionPanel>{sourceMenu}</ActionPanel>}
      />
      <List.Section title={`${short(text, 40)} · typed in ${nameOf(sourceId)}`}>
        {rows.map(({ id, result }) => (
          <List.Item
            key={id}
            title={result}
            subtitle={nameOf(id)}
            keywords={[nameOf(id)]}
            accessories={
              id === remembered[sourceId] ? [{ tag: 'Last used' }] : recent.includes(id) ? [{ text: 'Recent' }] : []
            }
            actions={
              <ActionPanel>
                <Action title="Copy and Switch Keyboard" icon={Icon.Keyboard} onAction={() => choose(id, result)} />
                <Action.CopyToClipboard content={result} shortcut={{ modifiers: ['cmd'], key: 'c' }} />
                {sourceMenu}
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  )
}
