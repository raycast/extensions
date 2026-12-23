import { LaunchProps } from "@raycast/api"
import { CityListView } from "./components/CityListView"
import { FavoritesProvider } from "./components/FavoritesProvider"

type LaunchContext = { cityName?: string }

export default function Command(props: LaunchProps<{ launchContext: LaunchContext }>) {
    return (
        <FavoritesProvider>
            <CityListView initialSearchText={props.launchContext?.cityName ?? ""} />
        </FavoritesProvider>
    )
}
