import { Action, ActionPanel } from '@raycast/api'
import type { Vpcgwv2 } from '@scaleway/sdk'
import { getGatewayUrl } from './urls'

type GatewayActionProps = {
  gateway: Vpcgwv2.Gateway
  toggleIsDetailOpen: () => void
}

export const GatewayAction = ({ gateway, toggleIsDetailOpen }: GatewayActionProps) => (
  <ActionPanel>
    <Action title="More Information" onAction={toggleIsDetailOpen} />
    <Action.OpenInBrowser url={getGatewayUrl(gateway)} />
    <Action.CopyToClipboard content={getGatewayUrl(gateway)} />
  </ActionPanel>
)
