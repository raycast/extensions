import type { Iamv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOption<T> = Parameters<typeof useDataLoader<T>>[2]

export const useApiKeysQuery = (
  params: Iamv1alpha1.ListAPIKeysRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListAPIKeysResponse>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'api-keys'], params)

  return useDataLoader(key, async () => iamV1alpha1.listAPIKeys(params), dataloaderOptions)
}

export const useAllApiKeysQuery = (
  params: Iamv1alpha1.ListAPIKeysRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListAPIKeysResponse['apiKeys']>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'api-keys', 'all'], params)

  return useDataLoader(key, async () => iamV1alpha1.listAPIKeys(params).all(), dataloaderOptions)
}
