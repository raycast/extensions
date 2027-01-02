import type { Registryv1 } from '@scaleway/sdk'
import { useDataLoader } from '@scaleway/use-dataloader'
import { getDataloaderKey } from 'helpers/getDataloaderKey'
import { useAPI } from 'helpers/useAPI'

type DataLoaderOptions<T> = Parameters<typeof useDataLoader<T>>[2]

export const useImagesQuery = (
  params: Registryv1.ListImagesRequest,
  dataloaderOptions: DataLoaderOptions<Registryv1.ListImagesResponse> = {},
) => {
  const { registryV1 } = useAPI()

  const key = getDataloaderKey(['registry', 'images'], params)

  return useDataLoader(key, async () => registryV1.listImages(params), dataloaderOptions)
}

export const useAllImagesQuery = (
  params: Registryv1.ListImagesRequest,
  dataloaderOptions: DataLoaderOptions<Registryv1.ListImagesResponse['images']> = {},
) => {
  const { registryV1 } = useAPI()

  const key = getDataloaderKey(['registry', 'images', 'all'], params)

  return useDataLoader(key, async () => registryV1.listImages(params).all(), dataloaderOptions)
}
