import { AI, openExtensionPreferences, showToast, Toast } from "@raycast/api"
import { showFailureToast } from "@raycast/utils"
import { GrokApiError, apiKey, loadModels } from "./lib/xai-api.ts"

export default async function Command() {
  let key: string
  try {
    key = apiKey()
  } catch (error) {
    await showFailureToast(error, {
      title: "xAI API key needed",
      message: error instanceof GrokApiError ? error.message : "Add an xAI API key in the extension preferences.",
      primaryAction: {
        title: "Open Preferences",
        onAction: () => {
          void openExtensionPreferences()
        },
      },
    })
    return
  }

  const toast = await showToast({ style: Toast.Style.Animated, title: "Refreshing Grok API models" })
  try {
    // Validate the key here so a bad key shows a clear error instead of a silent no-op.
    const models = await loadModels(key)
    await AI.refreshModels()
    toast.style = Toast.Style.Success
    toast.title = `Refreshed ${models.length} Grok API ${models.length === 1 ? "model" : "models"}`
  } catch (error) {
    toast.style = Toast.Style.Failure
    toast.title = "Could not refresh Grok API models"
    toast.message = error instanceof GrokApiError ? error.message : "Something went wrong."
    if (error instanceof GrokApiError && (error.status === 401 || error.status === 403)) {
      toast.primaryAction = {
        title: "Open Preferences",
        onAction: () => {
          void openExtensionPreferences()
        },
      }
    }
  }
}
