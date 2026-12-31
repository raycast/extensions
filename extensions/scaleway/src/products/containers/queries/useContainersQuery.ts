import type { Containerv1beta1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

export const useAllContainersQuery = (
  params: Containerv1beta1.ListContainersRequest,
  dataloaderOptions: DataLoaderOptions<Containerv1beta1.ListContainersResponse['containers']> = {},
) => {
  const { containerV1Beta1 } = useAPI()

  const key = getDataloaderKey(['containers', 'containers', 'all'], params)

  return useDataLoader(key, async () => containerV1Beta1.listContainers(params).all(), dataloaderOptions)
}
