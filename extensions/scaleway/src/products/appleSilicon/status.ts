import { Color, Icon } from '@raycast/api'
import { Applesiliconv1alpha1 } from '@scaleway/sdk'

export const SERVER_STATUSES = Applesiliconv1alpha1.SERVER_TRANSIENT_STATUSES.reduce(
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
    starting: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    ready: { source: Icon.CircleFilled, tintColor: Color.Green },
    error: { source: Icon.CircleFilled, tintColor: Color.Red },
    rebooting: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    updating: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    locking: { source: Icon.Lock, tintColor: Color.Red },
    locked: { source: Icon.Lock, tintColor: Color.Red },
    busy: { source: Icon.Lock, tintColor: Color.Red },
    unlocking: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    reinstalling: { source: Icon.CircleProgress100, tintColor: Color.Blue },
  },
)

export const getServerStatusIcon = (server: Applesiliconv1alpha1.Server) => SERVER_STATUSES[server.status]

export const isServerTransient = (server?: Applesiliconv1alpha1.Server) =>
  server ? Applesiliconv1alpha1.SERVER_TRANSIENT_STATUSES.includes(server.status) : false
