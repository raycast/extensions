import { WithAccessTokenComponentOrFn, withAccessToken } from "@raycast/utils";
import { authorize, google } from "../api/googleAuth";

export function withGoogleAuth(componentOrFn: WithAccessTokenComponentOrFn) {
  return withAccessToken({ authorize, client: google.client, onAuthorize: google.onAuthorize })(componentOrFn);
}
