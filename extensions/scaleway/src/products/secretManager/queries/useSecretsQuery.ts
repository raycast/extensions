import { Secretv1beta1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { fetchAllRegions } from '../../../helpers/fetchLocalities'
import { getDataloaderKey } from '../../../helpers/getDataloaderKey'
import { useAPI } from '../../../helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

const defaultRegions = Secretv1beta1.API.LOCALITY.type === 'region' ? Secretv1beta1.API.LOCALITY.regions : []

export const useAllZoneSecretsQuery = (
  params: Secretv1beta1.ListSecretsRequest,
  dataloaderOptions: DataLoaderOptions<Secretv1beta1.ListSecretsResponse['secrets']> = {},
) => {
  const { secretManager } = useAPI()

  const regions = params.region ? [params.region] : defaultRegions

  const key = getDataloaderKey(['SecretManager', 'listSecrets', 'all', regions], params)

  return useDataLoader(
    key,
    async () => fetchAllRegions(regions, async request => secretManager.listSecrets(request).all(), params),
    dataloaderOptions,
  )
}
