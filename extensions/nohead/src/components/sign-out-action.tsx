import { Action, Icon, PopToRootType, showHUD } from "@raycast/api"
import { signOut } from "../lib/auth"

export function SignOutAction() {
  return (
    <Action
      title="Sign out of Nohead"
      icon={Icon.Logout}
      onAction={async () => {
        await signOut()
        // Closed, as the command has nothing left it may load; the next
        // one signs in again.
        await showHUD("Signed out of Nohead", {
          clearRootSearch: true,
          popToRootType: PopToRootType.Immediate,
        })
      }}
    />
  )
}
