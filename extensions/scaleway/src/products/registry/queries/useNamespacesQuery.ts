import { Registryv1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

const defaultRegions = Registryv1.API.LOCALITY.type === 'region' ? Registryv1.API.LOCALITY.regions : []

export const useAllRegionNamespacesQuery = (
  params: Registryv1.ListNamespacesRequest,
  dataloaderOptions: DataLoaderOptions<Registryv1.ListNamespacesResponse['namespaces']> = {},
) => {
  const { registryV1 } = useAPI()

  const regions = params.region ? [params.region] : defaultRegions

  const key = getDataloaderKey(['Registry', 'namespaces', 'all', regions], params)

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => registryV1.listNamespaces(request).all(), params),
    dataloaderOptions,
  )
}
