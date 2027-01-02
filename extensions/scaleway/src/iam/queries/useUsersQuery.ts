import type { Iamv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOption<T> = Parameters<typeof useDataLoader<T>>[2]

export const useUsersQuery = (
  params: Iamv1alpha1.ListUsersRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListUsersResponse>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'users'], params)

  return useDataLoader(key, async () => iamV1alpha1.listUsers(params), dataloaderOptions)
}

export const useAllUsersQuery = (
  params: Iamv1alpha1.ListUsersRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListUsersResponse['users']>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'users', 'all'], params)

  return useDataLoader(key, async () => iamV1alpha1.listUsers(params).all(), dataloaderOptions)
}
