import { Color, Icon } from '@raycast/api'
import { Webhostingv1 } from '@scaleway/sdk'

type StatusIcon = { source: Icon; tintColor: Color }

export const HOSTING_STATUSES = Webhostingv1.HOSTING_TRANSIENT_STATUSES.reduce<
  Record<Webhostingv1.HostingStatus, StatusIcon>
>(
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
    delivering: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    ready: { source: Icon.CircleFilled, tintColor: Color.Green },
    deleting: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    error: { source: Icon.CircleFilled, tintColor: Color.Red },
    locked: { source: Icon.Lock, tintColor: Color.Red },
    migrating: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    updating: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    payment_pending: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    payment_failed: { source: Icon.CircleFilled, tintColor: Color.Red },
  },
)

export const getHostingStatusIcon = (hosting: Webhostingv1.Hosting | Webhostingv1.HostingSummary) =>
  HOSTING_STATUSES[hosting.status]

export const isHostingTransient = (hosting?: Webhostingv1.Hosting | Webhostingv1.HostingSummary) =>
  hosting ? Webhostingv1.HOSTING_TRANSIENT_STATUSES.includes(hosting.status) : false
