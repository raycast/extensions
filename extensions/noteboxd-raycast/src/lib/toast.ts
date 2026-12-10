import { Toast, showToast } from '@raycast/api';

export async function showFailureToast(title: string, err: unknown) {
  await showToast({
    style: Toast.Style.Failure,
    title,
    message: err instanceof Error ? err.message : 'Something went wrong',
  });
}
