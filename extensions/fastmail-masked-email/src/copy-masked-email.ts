import { Clipboard, Toast } from "@raycast/api";

export async function copyMaskedEmail(email: string, toast: Toast): Promise<boolean> {
  try {
    await Clipboard.copy(email);
    return true;
  } catch {
    toast.style = Toast.Style.Failure;
    toast.title = "Masked Email Created but Copy Failed";
    toast.message = email;
    return false;
  }
}
