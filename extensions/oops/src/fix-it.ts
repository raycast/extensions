import { launchCommand, LaunchProps, LaunchType, showHUD, showToast, Toast, updateCommandMetadata } from '@raycast/api'

import { applyConversion, type Arguments, keyMaps, type PickerContext, readInput, short, usableLayouts } from './common'
import { planRun } from './convert'
import { currentLayout } from './helper'
import { loadAliases, loadLastRun, loadRecent, loadTargets } from './state'

export default async function Command(props: LaunchProps<{ arguments: Arguments }>) {
  try {
    const layouts = await usableLayouts()
    const text = await readInput(props.arguments.text)
    if (!text.trim()) {
      await showHUD('Nothing to convert: select text or copy it first')
      return
    }

    const { input, detectedId, sourceId, order, pick, needsPicker } = planRun({
      text,
      layouts: await keyMaps(layouts),
      activeId: await currentLayout(),
      remembered: await loadTargets(),
      recent: await loadRecent(),
      aliases: await loadAliases(),
      last: await loadLastRun(),
      now: Date.now(),
    })
    if (!pick) {
      await showHUD('Nothing to convert: no other layout changes this text')
      return
    }
    // First time from this layout and more than one layout fits: show every option instead of guessing.
    if (needsPicker) {
      const context: PickerContext = { detectedId, sourceId }
      await launchCommand({ name: 'fix-it-as', type: LaunchType.UserInitiated, arguments: { text: input }, context })
      return
    }

    await applyConversion({ input, result: pick.result, sourceId, targetId: pick.id, order })

    const nameOf = (id: string) => layouts.find((l) => l.id === id)!.name
    await updateCommandMetadata({
      subtitle: `${short(input)} → ${short(pick.result)} · ${nameOf(sourceId)} → ${nameOf(pick.id)}`,
    })
    await showHUD(`Copied “${short(pick.result)}” · ${nameOf(pick.id)}`)
  } catch (error) {
    await showToast({
      style: Toast.Style.Failure,
      title: 'Oops failed',
      message: error instanceof Error ? error.message : String(error),
    })
  }
}
