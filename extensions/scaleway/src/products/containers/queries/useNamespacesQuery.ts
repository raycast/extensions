import { Containerv1beta1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]
const defaultRegions = Containerv1beta1.API.LOCALITY.type === 'region' ? Containerv1beta1.API.LOCALITY.regions : []

export const useAllRegionsNamespacesQuery = (
  params: Containerv1beta1.ListNamespacesRequest,
  dataloaderOptions: DataLoaderOptions<Containerv1beta1.ListNamespacesResponse['namespaces']> = {},
) => {
  const { containerV1Beta1 } = useAPI()
  const regions = params.region ? [params.region] : defaultRegions

  const key = getDataloaderKey(['containers', 'namespaces', 'all'], params)

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => containerV1Beta1.listNamespaces(request).all(), params),
    dataloaderOptions,
  )
}
