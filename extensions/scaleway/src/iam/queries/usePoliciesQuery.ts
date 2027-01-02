import type { Iamv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOption<T> = Parameters<typeof useDataLoader<T>>[2]

export const usePoliciesQuery = (
  params: Iamv1alpha1.ListPoliciesRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListPoliciesResponse>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'policies'], params)

  return useDataLoader(key, async () => iamV1alpha1.listPolicies(params), dataloaderOptions)
}

export const useAllPoliciesQuery = (
  params: Iamv1alpha1.ListPoliciesRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.ListPoliciesResponse['policies']>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'policies', 'all'], params)

  return useDataLoader(key, async () => iamV1alpha1.listPolicies(params).all(), dataloaderOptions)
}
