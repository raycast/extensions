import type { Functionv1beta1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

export const useAllFunctionsQuery = (
  params: Functionv1beta1.ListFunctionsRequest,
  dataloaderOptions: DataLoaderOptions<Functionv1beta1.ListFunctionsResponse['functions']> = {},
) => {
  const { functionV1beta1 } = useAPI()

  const key = getDataloaderKey(['functionV1beta1', 'func', 'all'], params)

  return useDataLoader(key, async () => functionV1beta1.listFunctions(params).all(), dataloaderOptions)
}
