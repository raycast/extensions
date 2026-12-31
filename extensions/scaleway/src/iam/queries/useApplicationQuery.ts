import type { Iamv1alpha1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOption<T> = Parameters<typeof useDataLoader<T>>[2]

export const useApplicationQuery = (
  params: Iamv1alpha1.GetApplicationRequest,
  dataloaderOptions?: DataLoaderOption<Iamv1alpha1.Application>,
) => {
  const { iamV1alpha1 } = useAPI()
  const key = getDataloaderKey(['iam', 'application'], params)

  return useDataLoader(key, async () => iamV1alpha1.getApplication(params), dataloaderOptions)
}
