import { Color, Icon, Image } from '@raycast/api';
import { StateKind } from './vpnCli';

export const STATE_ICONS: Record<StateKind, Image.ImageLike> = {
  on: { source: Icon.Lock, tintColor: Color.Green },
  off: { source: Icon.LockUnlocked, tintColor: Color.Red },
  busy: { source: Icon.CircleProgress50, tintColor: Color.Yellow },
  problem: { source: Icon.Warning, tintColor: Color.Orange },
};
