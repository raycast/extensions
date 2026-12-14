import { Alert, confirmAlert, showToast, Toast } from "@raycast/api"
import { showFailure } from "./data"
import { shortcut } from "./shortcuts"

/**
 * Asks before deleting what's named, deletes it, then offers Restore in
 * the toast that says so, as Nohead keeps it for 30 days.
 */
export async function deleteWithRestore<T>(options: {
  name: string
  /** What deleting it does, in the confirmation. */
  message: string
  remove: () => Promise<unknown>
  onDeleted: () => void
  restore: () => Promise<T>
  onRestored: (restored: T) => void
}) {
  const confirmed = await confirmAlert({
    title: `Delete “${options.name}”?`,
    message: options.message,
    primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
  })
  if (!confirmed) return
  try {
    await options.remove()
    options.onDeleted()
    await showToast({
      style: Toast.Style.Success,
      title: "Deleted",
      message: options.name,
      primaryAction: {
        title: "Restore",
        shortcut: shortcut("z"),
        async onAction(toast) {
          try {
            const restored = await options.restore()
            toast.title = "Restored"
            // Once: it's back.
            toast.primaryAction = undefined
            options.onRestored(restored)
          } catch (error) {
            await showFailure("Couldn’t restore", error)
          }
        },
      },
    })
  } catch (error) {
    await showFailure("Couldn’t delete", error)
  }
}
