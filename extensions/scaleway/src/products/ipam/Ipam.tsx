import { DataLoaderProvider } from '@scaleway/use-dataloader'
import { Ips } from './Ips'

export const Ipam = () => (
  <DataLoaderProvider>
    <Ips />
  </DataLoaderProvider>
)
