import { Vpcgwv2 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllZones } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

const defaultZones = Vpcgwv2.API.LOCALITY.type === 'zone' ? Vpcgwv2.API.LOCALITY.zones : []

export const useAllZonesGatewaysQuery = (
  params: Vpcgwv2.ListGatewaysRequest,
  dataloaderOptions: DataLoaderOptions<Vpcgwv2.ListGatewaysResponse['gateways']> = {},
) => {
  const { publicGatewaysV2 } = useAPI()

  const zones = params.zone ? [params.zone] : defaultZones

  const key = getDataloaderKey(['PublicGateways', 'all', zones], params)

  return useDataLoader(
    key,
    async () => fetchAllZones(zones, async request => publicGatewaysV2.listGateways(request).all(), params),
    dataloaderOptions,
  )
}
