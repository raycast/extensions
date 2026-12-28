import { Action, ActionPanel, getPreferenceValues, Icon, List } from "@raycast/api"
import { useFetch } from "@raycast/utils"
import { useState } from "react"
import { ResponseData } from "../../types/ResponseData"
import { ressourceUrl } from "../ressources/ressourceUrl"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"
import { CityListDropdownView } from "./CityListDropdownView"
import { CityListItemView } from "./CityListItemView"
import { useFavorites } from "./FavoritesProvider"

interface CityListViewProps {
    selectedCityId?: number
}

export const CityListView = ({ selectedCityId }: CityListViewProps) => {
    const [searchText, setSearchText] = useState<string>("")
    const [currentDate, setCurrentDate] = useState<Date>(
        new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())
    )
    const { isLoading, data } = useFetch<ResponseData>(ressourceUrl(searchText))

    const { favorites, isLoaded: areFavoritesLoaded, loadError: favoritesLoadError, retryLoad } = useFavorites()
    const favoriteIds = new Set(favorites.map((favorite) => favorite.geonameId))
    const { useCurrentLocation = false } = getPreferenceValues<Preferences>()
    const visibleFavorites = useCurrentLocation
        ? favorites
        : favorites.filter((favorite) => favorite.geonameId !== CURRENT_LOCATION_ID)

    return (
        <List
            isLoading={isLoading || (!areFavoritesLoaded && !favoritesLoadError)}
            onSearchTextChange={setSearchText}
            searchBarPlaceholder="Search a city..."
            searchBarAccessory={<CityListDropdownView setCurrentDate={setCurrentDate} />}
            isShowingDetail
            selectedItemId={selectedCityId === undefined ? undefined : String(selectedCityId)}
            throttle
        >
            {favoritesLoadError && (
                <List.Section title="Favorites">
                    <List.Item
                        id="favorites-load-error"
                        title="Couldn't load favorites"
                        subtitle={favoritesLoadError}
                        icon={Icon.ExclamationMark}
                        actions={
                            <ActionPanel>
                                <Action
                                    title="Retry Loading Favorites"
                                    icon={Icon.RotateClockwise}
                                    onAction={retryLoad}
                                />
                            </ActionPanel>
                        }
                    />
                </List.Section>
            )}
            {searchText.length === 0 ? (
                favoritesLoadError ? null : (
                    <List.Section title="Favorites">
                        {visibleFavorites.map((city) => {
                            const { geonameId, name, countryCode, timezone, coordinates } = city
                            return (
                                <CityListItemView
                                    key={geonameId}
                                    geonameId={geonameId}
                                    name={name}
                                    countryCode={countryCode}
                                    timezone={timezone}
                                    coordinates={coordinates}
                                    currentDate={currentDate}
                                    isFavorite
                                    areFavoritesLoaded={areFavoritesLoaded}
                                    favoritesLoadError={favoritesLoadError}
                                    retryLoadFavorites={retryLoad}
                                />
                            )
                        })}
                    </List.Section>
                )
            ) : (
                data?.records.map(({ record: { fields: city } }) => {
                    const { geoname_id, name, country_code, timezone, coordinates } = city
                    return (
                        <CityListItemView
                            key={geoname_id}
                            geonameId={geoname_id}
                            name={name}
                            countryCode={country_code}
                            timezone={timezone}
                            currentDate={currentDate}
                            coordinates={coordinates}
                            isFavorite={favoriteIds.has(geoname_id)}
                            areFavoritesLoaded={areFavoritesLoaded}
                            favoritesLoadError={favoritesLoadError}
                            retryLoadFavorites={retryLoad}
                        />
                    )
                })
            )}
        </List>
    )
}
