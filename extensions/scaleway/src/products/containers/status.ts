import { Color, Icon } from '@raycast/api'
import { Containerv1beta1 } from '@scaleway/sdk'

type StatusIcon = { source: Icon; tintColor: Color }

export const CONTAINER_STATUSES = Containerv1beta1.CONTAINER_TRANSIENT_STATUSES.reduce<
  Record<Containerv1beta1.ContainerStatus, StatusIcon>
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
    unknown: { source: Icon.QuestionMarkCircle, tintColor: Color.Purple },
    ready: { source: Icon.CircleFilled, tintColor: Color.Green },
    deleting: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    error: { source: Icon.CircleFilled, tintColor: Color.Red },
    locked: { source: Icon.Lock, tintColor: Color.Red },
    creating: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    pending: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    created: { source: Icon.CircleProgress100, tintColor: Color.Blue },
    locking: { source: Icon.Lock, tintColor: Color.Red },
    upgrading: { source: Icon.CircleProgress100, tintColor: Color.Blue },
  },
)

export const getContainerStatusIcon = (container: Containerv1beta1.Container) => CONTAINER_STATUSES[container.status]

export const isContainerTransient = (container?: Containerv1beta1.Container) =>
  container ? Containerv1beta1.CONTAINER_TRANSIENT_STATUSES.includes(container.status) : false
