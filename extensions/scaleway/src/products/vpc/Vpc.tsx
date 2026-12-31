import { DataLoaderProvider } from '@scaleway/use-dataloader'
import { PNetworks } from './PNetworks'

export const Vpc = () => (
  <DataLoaderProvider>
    <PNetworks />
  </DataLoaderProvider>
)
