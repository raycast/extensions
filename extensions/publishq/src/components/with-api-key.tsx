import type PublishQ from "@publishq/sdk";
import { ComponentType, useMemo } from "react";
import { createClient } from "../lib/api";
import { getApiKey } from "../lib/api-key";
import { ApiKeyRequired } from "./api-key-required";

export interface ClientProps {
  client: PublishQ;
}

export function withApiKey<P extends object>(Command: ComponentType<P & ClientProps>) {
  return function CommandWithApiKey(props: P) {
    const apiKey = getApiKey();
    const client = useMemo(() => (apiKey ? createClient(apiKey) : undefined), [apiKey]);
    if (!client) {
      return <ApiKeyRequired />;
    }
    return <Command {...props} client={client} />;
  };
}
