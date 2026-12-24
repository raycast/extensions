import { showToast, Toast } from "@raycast/api"
import { createContext, ReactNode, useContext } from "react"
import { CityItem } from "../../types/CityItem"
import { useCurrentLocationFavorite } from "../hooks/useCurrentLocationFavorite"
import { useFavoritesState } from "../hooks/useFavorites"
import { countryList } from "../ressources/countryList"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"

interface FavoritesContextProps {
    favorites: CityItem[]
    isLoaded: boolean
    loadError?: string
    retryLoad: () => void
    addToFavorites: (cityInfo: CityItem) => Promise<void>
    removeFromFavorites: (cityInfo: CityItem) => Promise<void>
    moveFavorite: (cityInfo: CityItem, direction: "up" | "down") => Promise<void>
}

interface FavoritesProviderProps {
    children?: ReactNode
}

const initialFavoritesContext: FavoritesContextProps = {
    favorites: [],
    isLoaded: false,
    retryLoad: () => undefined,
    addToFavorites: async () => undefined,
    removeFromFavorites: async () => undefined,
    moveFavorite: async () => undefined,
}

const FavoritesContext = createContext<FavoritesContextProps>(initialFavoritesContext)

export const FavoritesProvider = ({ children }: FavoritesProviderProps) => {
    const { favorites, setFavorites, isLoaded, loadError, retryLoad } = useFavoritesState({
        persistToLocalStorage: true,
    })
    useCurrentLocationFavorite({ setFavorites, isLoaded, showErrorToast: true })

    async function addToFavorites(cityInfo: CityItem): Promise<void> {
        if (!isLoaded) return

        if (cityInfo.geonameId === CURRENT_LOCATION_ID) return

        if (favorites.some((favorite: CityItem) => favorite.geonameId === cityInfo.geonameId)) {
            await showToast({
                style: Toast.Style.Failure,
                title: `${countryList[cityInfo.countryCode].flag} ${cityInfo.name} is already in your favorites`,
            })
        } else {
            setFavorites((current) => [...current, cityInfo])
            await showToast({
                style: Toast.Style.Success,
                title: `${countryList[cityInfo.countryCode].flag} ${cityInfo.name} was add to your favorites`,
            })
        }
    }

    async function removeFromFavorites(cityInfo: CityItem): Promise<void> {
        if (!isLoaded) return

        if (cityInfo.geonameId === CURRENT_LOCATION_ID) {
            await showToast({ style: Toast.Style.Failure, title: "Current location is managed by the setting" })
            return
        }

        if (favorites.some((favorite: CityItem) => favorite.geonameId === cityInfo.geonameId)) {
            setFavorites((current) => current.filter((favorite) => favorite.geonameId !== cityInfo.geonameId))
            await showToast({
                style: Toast.Style.Success,
                title: `${countryList[cityInfo.countryCode].flag} ${cityInfo.name} was removed from your favorites`,
            })
        }
    }

    async function moveFavorite(cityInfo: CityItem, direction: "up" | "down"): Promise<void> {
        if (!isLoaded) return
        if (cityInfo.geonameId === CURRENT_LOCATION_ID) return

        const index = favorites.findIndex((favorite) => favorite.geonameId === cityInfo.geonameId)

        if (favorites[0]?.geonameId === CURRENT_LOCATION_ID && direction === "up" && index === 1) {
            await showToast({
                style: Toast.Style.Failure,
                title: "Current location stays at the top of your favorites",
            })
            return
        }

        if (direction === "up") {
            if (index === 0) {
                await showToast({
                    style: Toast.Style.Failure,
                    title: `${countryList[cityInfo.countryCode].flag} ${
                        cityInfo.name
                    } is already at the top of your favorites`,
                })
            } else {
                const newFavorites = [...favorites]
                const temp = newFavorites[index - 1]
                newFavorites[index - 1] = newFavorites[index]
                newFavorites[index] = temp
                setFavorites(newFavorites)
            }
        }

        if (direction === "down") {
            if (index === favorites.length - 1) {
                await showToast({
                    style: Toast.Style.Failure,
                    title: `${countryList[cityInfo.countryCode].flag} ${
                        cityInfo.name
                    } is already at the bottom of your favorites`,
                })
            } else {
                const newFavorites = [...favorites]
                const temp = newFavorites[index + 1]
                newFavorites[index + 1] = newFavorites[index]
                newFavorites[index] = temp
                setFavorites(newFavorites)
            }
        }
    }

    return (
        <FavoritesContext.Provider
            value={{ favorites, isLoaded, loadError, retryLoad, addToFavorites, removeFromFavorites, moveFavorite }}
        >
            {children}
        </FavoritesContext.Provider>
    )
}

export const useFavorites = () => {
    const context = useContext(FavoritesContext)
    if (!context) {
        throw new Error("useFavorites must be used within a FavoritesProvider")
    }
    return context
}
