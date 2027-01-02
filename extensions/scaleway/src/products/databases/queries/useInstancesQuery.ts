import { Rdbv1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]
const defaultRegions = Rdbv1.API.LOCALITY.type === 'region' ? Rdbv1.API.LOCALITY.regions : []

export const useAllRegionInstancesQuery = (
  params: Rdbv1.ListInstancesRequest,
  dataloaderOptions?: DataLoaderOptions<Rdbv1.ListInstancesResponse['instances']>,
) => {
  const { relationalDatabaseV1 } = useAPI()

  const key = getDataloaderKey(['rdb', 'instances', 'all'], params)

  const regions = params.region ? [params.region] : defaultRegions

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => relationalDatabaseV1.listInstances(request).all(), params),
    dataloaderOptions,
  )
}
