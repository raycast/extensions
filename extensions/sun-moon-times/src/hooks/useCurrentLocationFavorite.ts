import { getPreferenceValues, showToast, Toast } from "@raycast/api"
import { usePromise } from "@raycast/utils"
import { Dispatch, SetStateAction, useEffect } from "react"
import { CityItem } from "../../types/CityItem"
import { getCurrentLocation } from "../location-app"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"

const LOCATION_REFRESH_INTERVAL_MS = 15 * 60 * 1000

interface CurrentLocationFavoriteOptions {
    setFavorites: Dispatch<SetStateAction<CityItem[]>>
    isLoaded: boolean
    showErrorToast?: boolean
}

export function useCurrentLocationFavorite({
    setFavorites,
    isLoaded,
    showErrorToast = false,
}: CurrentLocationFavoriteOptions) {
    const { useCurrentLocation = false } = getPreferenceValues<Preferences>()
    const { data, error, isLoading, revalidate } = usePromise(getCurrentLocation, [], {
        execute: useCurrentLocation,
        onError: (error) => {
            if (showErrorToast) {
                void showToast({
                    style: Toast.Style.Failure,
                    title: "Unable to update current location",
                    message: error.message,
                })
            }
        },
    })

    useEffect(() => {
        if (!isLoaded) return

        if (!useCurrentLocation) {
            setFavorites((current) =>
                current.some((city) => city.geonameId === CURRENT_LOCATION_ID)
                    ? current.filter((city) => city.geonameId !== CURRENT_LOCATION_ID)
                    : current
            )
            return
        }

        if (!data) return

        const countryCode = data.countryCode?.toUpperCase() ?? ""
        const cityName = data.locality || data.administrativeArea || data.country || "Current Location"
        const locationFavorite: CityItem = {
            geonameId: CURRENT_LOCATION_ID,
            name: cityName,
            countryCode,
            timezone: data.timeZone,
            coordinates: { lat: data.latitude, lon: data.longitude },
        }

        setFavorites((current) => {
            const previousLocation = current.find((city) => city.geonameId === CURRENT_LOCATION_ID)
            if (
                previousLocation?.name === locationFavorite.name &&
                previousLocation.countryCode === locationFavorite.countryCode &&
                previousLocation.timezone === locationFavorite.timezone &&
                previousLocation.coordinates.lat === locationFavorite.coordinates.lat &&
                previousLocation.coordinates.lon === locationFavorite.coordinates.lon &&
                current[0]?.geonameId === CURRENT_LOCATION_ID
            ) {
                return current
            }
            return [locationFavorite, ...current.filter((city) => city.geonameId !== CURRENT_LOCATION_ID)]
        })
    }, [data, isLoaded, setFavorites, useCurrentLocation])

    useEffect(() => {
        if (!useCurrentLocation) return

        const timer = setInterval(() => void revalidate(), LOCATION_REFRESH_INTERVAL_MS)
        return () => clearInterval(timer)
    }, [revalidate, useCurrentLocation])

    return { isLoading: useCurrentLocation && isLoading, error: useCurrentLocation ? error : undefined, revalidate }
}
