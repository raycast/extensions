import { LaunchProps } from "@raycast/api"
import { CityListView } from "./components/CityListView"
import { FavoritesProvider } from "./components/FavoritesProvider"

type LaunchContext = { geonameId?: number }

export default function Command(props: LaunchProps<{ launchContext: LaunchContext }>) {
    return (
        <FavoritesProvider>
            <CityListView selectedCityId={props.launchContext?.geonameId} />
        </FavoritesProvider>
    )
}
