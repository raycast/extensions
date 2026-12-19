// Keyboard layout access, implemented in Swift (swift/Sources/OopsKeyboard.swift) and compiled by Raycast.
import * as keyboard from 'swift:../swift'

import type { KeyMap } from './convert'

export type Layout = { id: string; name: string }

export const listLayouts = (): Promise<Layout[]> => keyboard.listLayouts()
export const currentLayout = (): Promise<string> => keyboard.currentLayout()
export const selectLayout = (id: string): Promise<void> => keyboard.selectLayout(id)
export const keyMap = async (id: string): Promise<KeyMap> => (await keyboard.keyMap(id)) as KeyMap
