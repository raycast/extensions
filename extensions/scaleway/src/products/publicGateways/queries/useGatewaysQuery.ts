import { Vpcgwv2 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllZones } from 'helpers/fetchLocalities'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

const defaultZones = Vpcgwv2.API.LOCALITY.type === 'zone' ? Vpcgwv2.API.LOCALITY.zones : []

export const useAllZonesGatewaysQuery = (
  params: Vpcgwv2.ListGatewaysRequest,
  dataloaderOptions: DataLoaderOptions<Vpcgwv2.ListGatewaysResponse['gateways']> = {}
) => {
  const { publicGatewaysV1 } = useAPI()

  const zones = params.zone ? [params.zone] : defaultZones

  const key = ['PublicGateways', 'all', zones, Object.entries(params).sort()].flat(3)

  return useDataLoader(
    key,
    () => fetchAllZones(zones, (request) => publicGatewaysV1.listGateways(request).all(), params),
    dataloaderOptions
  )
}
