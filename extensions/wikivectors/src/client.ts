import { getPreferenceValues } from "@raycast/api"
import { WikiVectors } from "wikivectors"

export function client(): WikiVectors {
  const { apiKey } = getPreferenceValues<Preferences>()
  return new WikiVectors({ apiKey: apiKey.trim(), timeout: 30000 })
}
