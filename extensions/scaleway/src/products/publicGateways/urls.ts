import type { Vpcgwv2 } from '@scaleway/sdk'
import { CONSOLE_URL } from '../../constants'

export const getGatewayUrl = (gateway: Vpcgwv2.Gateway) =>
  `${CONSOLE_URL}/public-gateway/public-gateways/${gateway.zone}/${gateway.id}/overview`
