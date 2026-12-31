import { Webhostingv1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

const defaultRegions =
  Webhostingv1.HostingAPI.LOCALITY.type === 'region' ? Webhostingv1.HostingAPI.LOCALITY.regions : []

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

export const useAllRegionHostingsQuery = (
  params: Webhostingv1.HostingApiListHostingsRequest,
  dataloaderOptions: DataLoaderOptions<Webhostingv1.ListHostingsResponse['hostings']>,
) => {
  const { webhostingv1 } = useAPI()

  const regions = params.region ? [params.region] : defaultRegions

  const key = getDataloaderKey(['webhosting', 'hosting', 'all', regions], params)

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => webhostingv1.listHostings(request).all(), params),
    dataloaderOptions,
  )
}
