import { Color, Icon } from '@raycast/api'
import { Vpcgwv2 } from '@scaleway/sdk'

type StatusIcon = { source: Icon; tintColor: Color }

export const GATEWAY_STATUSES = Vpcgwv2.GATEWAY_TRANSIENT_STATUSES.reduce<Record<Vpcgwv2.GatewayStatus, StatusIcon>>(
  (acc, transientStatus) => {
    acc[transientStatus] = {
      ...acc[transientStatus],
      source: Icon.CircleProgress100,
      tintColor: Color.Blue,
    }
    return acc
  },
  {
    unknown_status: { source: Icon.QuestionMarkCircle, tintColor: Color.Purple },
    stopped: { source: Icon.CircleFilled, tintColor: Color.PrimaryText },
    allocating: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    configuring: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    running: { source: Icon.CircleFilled, tintColor: Color.Green },
    stopping: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    failed: { source: Icon.CircleFilled, tintColor: Color.Red },
    deleting: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    locked: { source: Icon.Lock, tintColor: Color.Red },
  },
)

export const getGatewayStatusIcon = (gateway: Vpcgwv2.Gateway) => GATEWAY_STATUSES[gateway.status]
