import { Boxd } from "@boxd-sh/sdk";
import { toCredentialError } from "@/modules/boxd/lib/auth/map-sdk-error";

export async function checkAccount(
  apiKey: string,
  baseUrl: string,
): Promise<void> {
  const client = new Boxd({ apiKey: apiKey, baseURL: baseUrl });
  try {
    await client.account.get();
  } catch (cause: unknown) {
    throw toCredentialError(cause);
  } finally {
    await client.close();
  }
}
