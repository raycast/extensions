import { Form, LaunchProps } from "@raycast/api";

import { CreateClient } from "@/components/clients/CreateClient";

export default function Command({ draftValues }: LaunchProps<{ draftValues: Form.Values }>) {
  return <CreateClient draftValues={draftValues} />;
}
