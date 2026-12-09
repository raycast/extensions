import { Action, Alert, confirmAlert, Icon, popToRoot, updateCommandMetadata } from '@raycast/api'
import { revokeToken } from './api'
import { removeLocalTokens } from './oauth'

export default function SignOutAction() {
  async function onSignOut() {
    const confirmed = await confirmAlert({
      message: 'You can connect your account again the next time you open a command.',
      primaryAction: { style: Alert.ActionStyle.Destructive, title: 'Sign out' },
      title: 'Sign out of Resilience Club?',
    })

    if (!confirmed) {
      return
    }

    await revokeToken().catch(() => undefined)
    await removeLocalTokens()
    await updateCommandMetadata({ subtitle: null })
    await popToRoot()
  }

  return <Action icon={Icon.Logout} onAction={onSignOut} style={Action.Style.Destructive} title="Sign out" />
}
