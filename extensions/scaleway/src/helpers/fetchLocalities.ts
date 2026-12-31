import type { Region, Zone } from '@scaleway/sdk-client'

type RegionFetcher<T, R> = (request: R) => Promise<T[]>
type ZoneFetcher<T, R> = (request: R) => Promise<T[]>

/**
 * Executes a request for several zones at once.
 *
 * @param zones - The zones
 * @param fetcher - The fetcher
 * @param request - The request
 * @returns The resolved promise
 *
 * @internal
 */
export const fetchAllZones = async <T, R extends { zone?: Zone | null }>(
  zones: Zone[],
  fetcher: ZoneFetcher<T, R>,
  request: R,
) => {
  const results = await Promise.all(zones.map(async zone => fetcher({ ...request, zone })))

  return results.flat()
}

/**
 * Executes a request for several regions at once.
 *
 * @param regions - The regions
 * @param fetcher - The fetcher
 * @param request - The request
 * @returns The resolved promise
 *
 * @internal
 */
export const fetchAllRegions = async <T, R extends { region?: Region | null }>(
  regions: Region[],
  fetcher: RegionFetcher<T, R>,
  request: R,
) => {
  const results = await Promise.all(regions.map(async region => fetcher({ ...request, region })))

  return results.flat()
}
