import { Form, getPreferenceValues } from "@raycast/api";

import { AuthProvider } from "./v8/components/AuthContext";
import { RandomPassword } from "./v8/components/RandomPassword";

export default function Command() {
  return getPreferenceValues<Preferences>().version == "v8" ? (
    <AuthProvider loadingView={<Form isLoading />}>
      <RandomPassword />
    </AuthProvider>
  ) : null;
}
