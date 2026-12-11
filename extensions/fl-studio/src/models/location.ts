import { randomUUID } from "node:crypto";

export type Location = {
  id: string;
  name: string;
  path: string;
};

export type LocationFormValues = Pick<Location, "name" | "path">;

export function createLocation(values: LocationFormValues): Location {
  return { id: randomUUID(), ...values };
}
