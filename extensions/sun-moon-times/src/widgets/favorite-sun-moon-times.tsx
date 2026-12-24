import { Action, ActionPanel, getPreferenceValues, launchCommand, LaunchType, Widget } from "@raycast/api"
import sunCalc from "suncalc"
import { CityItem } from "../../types/CityItem"
import { useCurrentLocationFavorite } from "../hooks/useCurrentLocationFavorite"
import { useFavoritesState } from "../hooks/useFavorites"
import { countryList } from "../ressources/countryList"
import { convertDateToString } from "../utils/convertDateToString"
import { CURRENT_LOCATION_ID } from "../utils/currentLocation"

function formatEvent(date: Date | undefined, timezone: string): string {
    return date && Number.isFinite(date.getTime()) ? convertDateToString(date, timezone) : "—"
}

function getTimezoneOffset(date: Date, timezone: string): string {
    const resolvedTimezone = timezone === "America/Ciudad_Juarez" ? "America/Boise" : timezone
    return (
        new Intl.DateTimeFormat("en-US", { timeZone: resolvedTimezone, timeZoneName: "shortOffset" })
            .formatToParts(date)
            .find((part) => part.type === "timeZoneName")?.value ?? timezone
    )
}

function getDateKey(date: Date, timezone: string): string {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date)
    const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
    return `${values.year}-${values.month}-${values.day}`
}

function getLocalNoonDate(year: number, month: number, day: number, timezone: string): Date {
    const targetLocalNoon = Date.UTC(year, month - 1, day, 12)
    let timestamp = targetLocalNoon
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric",
        hourCycle: "h23",
    })

    // Convert the desired wall-clock noon in the city's time zone into a UTC instant.
    for (let attempt = 0; attempt < 2; attempt++) {
        const parts = formatter.formatToParts(new Date(timestamp))
        const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]))
        const formattedAsUtc = Date.UTC(
            Number(values.year),
            Number(values.month) - 1,
            Number(values.day),
            Number(values.hour),
            Number(values.minute),
            Number(values.second)
        )
        timestamp += targetLocalNoon - formattedAsUtc
    }

    return new Date(timestamp)
}

function getTodayTimes(city: CityItem) {
    const { lat, lon } = city.coordinates
    const now = new Date()
    const dateParts = new Intl.DateTimeFormat("en-US", {
        timeZone: city.timezone,
        year: "numeric",
        month: "numeric",
        day: "numeric",
    }).formatToParts(now)
    const dateValues = Object.fromEntries(dateParts.map(({ type, value }) => [type, value]))
    const year = Number(dateValues.year)
    const month = Number(dateValues.month)
    const day = Number(dateValues.day)
    const localDate = getLocalNoonDate(year, month, day, city.timezone)
    const solarTimes = sunCalc.getTimes(localDate, lat, lon)
    const targetDateKey = getDateKey(localDate, city.timezone)
    const utcMidnight = Date.UTC(year, month - 1, day)
    const moonTimes: { rise?: Date; set?: Date } = {}

    // Moon events can fall on a different UTC date than the city's local calendar date.
    for (const dayOffset of [-1, 0, 1]) {
        const events = sunCalc.getMoonTimes(new Date(utcMidnight + dayOffset * 24 * 60 * 60 * 1000), lat, lon, true)
        for (const event of ["rise", "set"] as const) {
            const eventDate = events[event]
            if (eventDate && getDateKey(eventDate, city.timezone) === targetDateKey && !moonTimes[event]) {
                moonTimes[event] = eventDate
            }
        }
    }

    return {
        sunrise: solarTimes.sunrise,
        sunset: solarTimes.sunset,
        moonrise: moonTimes.rise,
        moonset: moonTimes.set,
    }
}

export default function FavoriteSunTimesWidget() {
    const { favorites, setFavorites, isLoaded, loadError, retryLoad } = useFavoritesState()
    const { error: locationError, revalidate: retryLocation } = useCurrentLocationFavorite({ setFavorites, isLoaded })
    const { useCurrentLocation = false } = getPreferenceValues<Preferences>()
    const visibleFavorites = useCurrentLocation
        ? favorites
        : favorites.filter((city) => city.geonameId !== CURRENT_LOCATION_ID)
    const errorItemCount = Number(Boolean(loadError)) + Number(Boolean(locationError))
    const favoriteLimit = Math.max(0, 12 - errorItemCount)

    return (
        <Widget.List isLoading={!isLoaded && !loadError} layout={Widget.List.Layout.Tiles}>
            {!loadError && (
                <Widget.EmptyState
                    title="No favorite cities yet"
                    subtitle="Add cities to your favorites to see their daily times here."
                />
            )}
            {loadError && (
                <Widget.List.Item
                    id="favorites-error"
                    title="Couldn't load favorite cities"
                    subtitle={loadError}
                    actions={
                        <ActionPanel>
                            <Action title="Retry Loading Favorites" onAction={retryLoad} />
                        </ActionPanel>
                    }
                />
            )}
            {locationError && (
                <Widget.List.Item
                    id="location-error"
                    title="Couldn't update current location"
                    subtitle={locationError.message}
                    actions={
                        <ActionPanel>
                            <Action title="Retry Current Location" onAction={() => void retryLocation()} />
                        </ActionPanel>
                    }
                />
            )}
            {visibleFavorites.slice(0, favoriteLimit).map((city) => {
                const times = getTodayTimes(city)
                const timezone = city.timezone
                const timezoneOffset = getTimezoneOffset(new Date(), timezone)
                const title = `☀️ ↑ ${formatEvent(times.sunrise, timezone)} ↓ ${formatEvent(
                    times.sunset,
                    timezone
                )}\n🌙 ↑ ${formatEvent(times.moonrise, timezone)} ↓ ${formatEvent(times.moonset, timezone)}`

                return (
                    <Widget.List.Item
                        key={city.geonameId}
                        id={String(city.geonameId)}
                        title={title}
                        subtitle={`${
                            city.geonameId === CURRENT_LOCATION_ID ? "📍" : countryList[city.countryCode]?.flag ?? "🌍"
                        } ${city.name} · ${timezoneOffset}`}
                        actions={
                            <ActionPanel>
                                <Action
                                    title="Open City in Sun/Moon Times"
                                    onAction={() =>
                                        launchCommand({
                                            name: "index",
                                            type: LaunchType.UserInitiated,
                                            context:
                                                city.geonameId === CURRENT_LOCATION_ID
                                                    ? {}
                                                    : { geonameId: city.geonameId },
                                        })
                                    }
                                />
                            </ActionPanel>
                        }
                    />
                )
            })}
        </Widget.List>
    )
}
