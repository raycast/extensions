import { Cache, LocalStorage } from "@raycast/api"
import { useCachedState } from "@raycast/utils"
import { useCallback, useEffect, useState } from "react"
import { CityItem } from "../../types/CityItem"

export const FAVORITES_STORAGE_KEY = "favorites"
const FAVORITES_CACHE_KEY = "sun-moon-times-favorites"
const favoritesCache = new Cache()

function isCityItem(value: unknown): value is CityItem {
    if (typeof value !== "object" || value === null) return false

    const city = value as Partial<CityItem>
    return (
        typeof city.geonameId === "number" &&
        typeof city.name === "string" &&
        typeof city.countryCode === "string" &&
        typeof city.timezone === "string" &&
        typeof city.coordinates?.lat === "number" &&
        typeof city.coordinates?.lon === "number"
    )
}

function parseFavorites(value: string | undefined): CityItem[] {
    if (value === undefined) return []

    let parsed: unknown
    try {
        parsed = JSON.parse(value)
    } catch {
        throw new Error("Saved favorites are not valid JSON. The stored data was left untouched.")
    }

    if (!Array.isArray(parsed) || !parsed.every(isCityItem)) {
        throw new Error("Saved favorites have an invalid format. The stored data was left untouched.")
    }

    return parsed as CityItem[]
}

/**
 * Keep favorites in Raycast's shared Cache for reactive updates across commands and widgets,
 * and mirror them to LocalStorage so existing saved favorites remain available.
 */
export function useFavoritesState({ persistToLocalStorage = false }: { persistToLocalStorage?: boolean } = {}) {
    const [favorites, setFavorites] = useCachedState<CityItem[]>(FAVORITES_CACHE_KEY, [])
    const [isLoaded, setIsLoaded] = useState(false)
    const [canPersist, setCanPersist] = useState(() => {
        return !persistToLocalStorage || favoritesCache.has(FAVORITES_CACHE_KEY)
    })
    const [loadError, setLoadError] = useState<string>()
    const [loadAttempt, setLoadAttempt] = useState(0)

    const retryLoad = useCallback(() => {
        setIsLoaded(false)
        setLoadError(undefined)
        setLoadAttempt((attempt) => attempt + 1)
    }, [])

    useEffect(() => {
        let cancelled = false

        async function loadFavorites() {
            try {
                setLoadError(undefined)
                // Cache is the live source of truth after initialization. Retry explicitly reloads
                // LocalStorage because a failed first read may have allowed another hook to cache
                // only the synthetic current-location favorite.
                if (loadAttempt > 0 || !favoritesCache.has(FAVORITES_CACHE_KEY)) {
                    const storedFavorites = await LocalStorage.getItem<string>(FAVORITES_STORAGE_KEY)
                    if (!cancelled && (loadAttempt > 0 || !favoritesCache.has(FAVORITES_CACHE_KEY))) {
                        setFavorites(parseFavorites(storedFavorites))
                    }
                }
                if (!cancelled) {
                    setCanPersist(true)
                    setIsLoaded(true)
                }
            } catch (error) {
                if (!cancelled) {
                    setLoadError(error instanceof Error ? error.message : String(error))
                    setCanPersist(false)
                    setIsLoaded(false)
                }
            }
        }

        void loadFavorites()
        return () => {
            cancelled = true
        }
    }, [loadAttempt, setFavorites])

    useEffect(() => {
        if (!isLoaded || !canPersist || !persistToLocalStorage) return

        let cancelled = false
        async function persistFavorites() {
            try {
                if (!cancelled) {
                    if (favorites.length === 0) {
                        await LocalStorage.removeItem(FAVORITES_STORAGE_KEY)
                    } else {
                        await LocalStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(favorites))
                    }
                }
            } catch {
                // The shared Raycast Cache remains the live source of truth for this session.
            }
        }

        void persistFavorites()
        return () => {
            cancelled = true
        }
    }, [favorites, isLoaded, canPersist, persistToLocalStorage])

    return { favorites, setFavorites, isLoaded, loadError, retryLoad }
}
