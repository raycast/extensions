import { apiFetch } from "../api";
import { endpoints } from "../constants";
import { IncidentsResponse } from "../interface";

// Returns the first page of incidents, since an account can have thousands of them
export default async function () {
  return apiFetch<IncidentsResponse>(endpoints.incidents);
}
