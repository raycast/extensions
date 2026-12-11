import { Action, Keyboard } from '@raycast/api';

import { BoardGame } from '../models';

interface UrlActionsProps {
  item: BoardGame;
}

export default function UrlActions({ item }: UrlActionsProps) {
  return (
    <>
      <Action.OpenInBrowser url={item.url} />
      <Action.CopyToClipboard content={item.url} shortcut={Keyboard.Shortcut.Common.Copy} />
    </>
  );
}
