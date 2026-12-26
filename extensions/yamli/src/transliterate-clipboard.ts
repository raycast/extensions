import { Clipboard, showHUD } from '@raycast/api';
import { showFailure } from './lib/toast.ts';
import { loadYomli } from './lib/yomli.ts';

const HUD_LENGTH = 40;

export default async function command(): Promise<void> {
  try {
    const text = (await Clipboard.readText()) ?? '';
    if (!text.trim()) return await showHUD('The clipboard has no text');

    const { engine } = await loadYomli();
    const arabic = engine.transliterate(text);
    if (arabic === text) return await showHUD('Nothing to transliterate');

    await Clipboard.copy(arabic);
    const characters = Array.from(arabic);
    const cut =
      characters.length > HUD_LENGTH ? `${characters.slice(0, HUD_LENGTH).join('')}…` : arabic;
    await showHUD(`Copied ${cut}`);
  } catch (error) {
    await showFailure('Could Not Transliterate', error);
  }
}
