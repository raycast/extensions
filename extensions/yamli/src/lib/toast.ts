import { showToast, Toast } from '@raycast/api';

export async function showFailure(title: string, error: unknown): Promise<void> {
  await showToast({ style: Toast.Style.Failure, title, message: String(error) });
}
