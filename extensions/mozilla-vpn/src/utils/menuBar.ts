import { launchCommand, LaunchType } from '@raycast/api';

// The menu bar command is unloaded between refreshes, so the only way to update
// it after a change made elsewhere is to launch it in the background.
export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({ name: 'menubar', type: LaunchType.Background });
  } catch {
    // The user has not enabled the menu bar command
  }
}
