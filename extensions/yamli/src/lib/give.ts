/* Gives a sentence to the front app or the clipboard, then leaves the command. */
import { Clipboard, closeMainWindow, popToRoot, PopToRootType, showHUD } from '@raycast/api';
import { useRef } from 'react';
import { showFailure } from './toast.ts';

/** The sentence is out by now, so what follows may fail quietly. */
const ignore = (): void => {};

type Take = () => string | Promise<string>;

export function useGive() {
  // A second ↵ before the sentence is out would give it twice.
  const busy = useRef(false);
  const once = async (give: () => Promise<void>): Promise<void> => {
    if (busy.current) return;
    busy.current = true;
    try {
      await give();
    } finally {
      busy.current = false;
    }
  };

  const paste = (take: Take): Promise<void> =>
    once(async () => {
      const text = await take();
      try {
        // The view must outlive the window, or a failed paste would lose the sentence.
        await closeMainWindow({ popToRootType: PopToRootType.Suspended });
        await Clipboard.paste(text);
      } catch (error) {
        return showFailure('Could Not Paste', error);
      }
      await popToRoot({ clearSearchBar: true }).catch(ignore);
    });

  const copy = (take: Take): Promise<void> =>
    once(async () => {
      const text = await take();
      try {
        await Clipboard.copy(text);
      } catch (error) {
        return showFailure('Could Not Copy', error);
      }
      await showHUD('Copied').catch(ignore);
      await popToRoot({ clearSearchBar: true }).catch(ignore);
    });

  return { paste, copy };
}
