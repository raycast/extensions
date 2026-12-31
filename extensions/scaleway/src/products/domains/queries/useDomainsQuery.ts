import type { Domainv2beta1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

export const useAllDomainsQuery = (
  params: Domainv2beta1.RegistrarApiListDomainsRequest,
  dataloaderOptions: DataLoaderOptions<Domainv2beta1.ListDomainsResponse['domains']> = {},
) => {
  const { domainRegistrarV2beta1 } = useAPI()

  const key = getDataloaderKey(['Domains', 'domains', 'all'], params)

  return useDataLoader(key, async () => domainRegistrarV2beta1.listDomains(params).all(), dataloaderOptions)
}
