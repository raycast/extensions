import { Vpcv2 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

const defaultRegions = Vpcv2.API.LOCALITY.type === 'region' ? Vpcv2.API.LOCALITY.regions : []

export const useAllRegionsPrivateNetworksQuery = (
  params: Vpcv2.ListPrivateNetworksRequest,
  dataloaderOptions: DataLoaderOptions<Vpcv2.ListPrivateNetworksResponse['privateNetworks']> = {},
) => {
  const { vpcV2 } = useAPI()

  const regions = params.region ? [params.region] : defaultRegions

  const key = getDataloaderKey(['vpcV2', 'listPrivateNetworks', 'allRegions', regions], params)

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => vpcV2.listPrivateNetworks(request).all(), params),
    dataloaderOptions,
  )
}
