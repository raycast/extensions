import { Action, ActionPanel, Alert, confirmAlert, Icon, List } from "@raycast/api"
import { CityItem } from "../../types/CityItem"
import { countryList } from "../ressources/countryList"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"
import { getTimeAndDataUrl } from "../utils/getTimeAndDataUrl"
import { DetailView } from "./DetailView"
import { useFavorites } from "./FavoritesProvider"

interface CityListItemViewProps extends CityItem {
    currentDate: Date
    isFavorite?: boolean
    areFavoritesLoaded: boolean
    favoritesLoadError?: string
    retryLoadFavorites: () => void
}

export const CityListItemView = ({
    geonameId,
    name,
    countryCode,
    timezone,
    coordinates,
    currentDate,
    isFavorite,
    areFavoritesLoaded,
    favoritesLoadError,
    retryLoadFavorites,
}: CityListItemViewProps) => {
    const city = { geonameId, name, countryCode, timezone, coordinates }

    const { addToFavorites, removeFromFavorites, moveFavorite } = useFavorites()
    const isCurrentLocation = geonameId === CURRENT_LOCATION_ID

    return (
        <List.Item
            id={String(geonameId)}
            key={geonameId}
            icon={{ source: isCurrentLocation ? "📍" : countryList[countryCode]?.flag ?? "🌍" }}
            title={name}
            detail={
                <DetailView
                    geonameId={geonameId}
                    name={name}
                    countryCode={countryCode}
                    timezone={timezone}
                    coordinates={coordinates}
                    currentDate={currentDate}
                />
            }
            actions={
                <ActionPanel>
                    {!isCurrentLocation && (
                        <Action.OpenInBrowser
                            title="Open on TimeAndDate.com"
                            icon={Icon.Globe}
                            url={getTimeAndDataUrl(countryCode, city.name)}
                        />
                    )}
                    {favoritesLoadError && (
                        <Action
                            title="Retry Loading Favorites"
                            icon={Icon.RotateClockwise}
                            onAction={retryLoadFavorites}
                        />
                    )}
                    {favoritesLoadError || !areFavoritesLoaded ? null : isCurrentLocation ? null : isFavorite ? (
                        <>
                            <Action
                                title="Remove From Favorites"
                                style={Action.Style.Destructive}
                                icon={Icon.Trash}
                                shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                                onAction={async () => {
                                    if (
                                        await confirmAlert({
                                            title: "Remove from favorites?",
                                            message: `${countryList[countryCode]?.flag ?? "🌍"} ${name}`,
                                            primaryAction: { title: "Remove", style: Alert.ActionStyle.Destructive },
                                        })
                                    ) {
                                        await removeFromFavorites(city)
                                    }
                                }}
                            />
                            <Action
                                title="Move Favorite Up"
                                icon={Icon.ArrowUp}
                                shortcut={{ modifiers: ["cmd", "opt"], key: "arrowUp" }}
                                onAction={async () => await moveFavorite(city, "up")}
                            />
                            <Action
                                title="Move Favorite Down"
                                icon={Icon.ArrowDown}
                                shortcut={{ modifiers: ["cmd", "opt"], key: "arrowDown" }}
                                onAction={async () => await moveFavorite(city, "down")}
                            />
                        </>
                    ) : (
                        <Action
                            title="Add to Favorites"
                            icon={Icon.Star}
                            shortcut={{ modifiers: ["cmd", "shift"], key: "f" }}
                            onAction={async () => await addToFavorites(city)}
                        />
                    )}
                </ActionPanel>
            }
        />
    )
}
