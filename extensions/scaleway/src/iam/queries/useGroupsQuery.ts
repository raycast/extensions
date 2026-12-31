import type { Iamv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOption<T> = Parameters<typeof useDataLoader<T>>[2]

export const useGroupsQuery = (
  params: Iamv1alpha1.ListGroupsRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListGroupsResponse>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'groups'], params)

  return useDataLoader(key, async () => iamV1alpha1.listGroups(params), dataloaderOptions)
}

export const useAllGroupsQuery = (
  params: Iamv1alpha1.ListGroupsRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListGroupsResponse['groups']>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'groups', 'all'], params)

  return useDataLoader(key, async () => iamV1alpha1.listGroups(params).all(), dataloaderOptions)
}
