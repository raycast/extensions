import { Configuration, Middleware } from "@hostafrica/ha-sdk-typescript";
import { Action, getPreferenceValues, Keyboard } from "@raycast/api";

    const {api_token} = getPreferenceValues<Preferences>();
    const middleware: Middleware = {
        async post({ response }) {
    if (!response.ok) {
    const error = await response.json() as {status: "error", message: string};
    throw new Error(error.message)
    }
    },  
    }

export const CONFIG = new Configuration({
            accessToken: api_token,
            middleware: [middleware]
        })

        export const OpenInHostAfrica = ({route}: {route: string}) => <Action.OpenInBrowser icon="icon-512.png" title="Open in HostAfrica" url={`https://panel.hostafrica.com/${route}`} shortcut={Keyboard.Shortcut.Common.Open} />