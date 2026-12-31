import { Applesiliconv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllZones } from 'helpers/fetchLocalities'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

// https://github.com/scaleway/scaleway-sdk-js/pull/2573
const defaultZones = Applesiliconv1alpha1.API.LOCALITY.type === 'zone' ? Applesiliconv1alpha1.API.LOCALITY.zones : []

export const useAllZoneServersQuery = (
  params: Applesiliconv1alpha1.ListServersRequest,
  dataloaderOptions: DataLoaderOptions<Applesiliconv1alpha1.ListServersResponse['servers']> = {},
) => {
  const { appleSiliconV1Alpha1 } = useAPI()

  const zones = params.zone ? [params.zone] : defaultZones

  const key = getDataloaderKey(['AppleSilicon', 'servers', 'all', zones], params)

  return useDataLoader(
    key,
    async () => fetchAllZones(zones, async request => appleSiliconV1Alpha1.listServers(request).all(), params),
    dataloaderOptions,
  )
}
