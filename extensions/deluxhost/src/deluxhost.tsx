import { Action, getPreferenceValues } from "@raycast/api";
import { ErrorResult, Order, Pagination, Service, Ticket } from "./types";

const { api_token } = getPreferenceValues<Preferences>();
export const API_URL = "https://api.deluxhost.net/v1/";
export const API_HEADERS = {
  Authorization: `Bearer ${api_token}`,
};
export const PAGE_LIMIT = 25;
export const parseDeluxHostResponse = async <T,>(response: Response) => {
  const result = await response.json();
  if (!response.ok) {
    const error = result as ErrorResult;
    throw new Error(error.message || error.code);
  }
  return result as T;
};
const makeRequest = async <T,>(endpoint: string) => {
  const response = await fetch(API_URL + endpoint, {
    headers: API_HEADERS,
  });
  const result = await parseDeluxHostResponse<T>(response);
  return result;
};
const makePaginatedRequest = async <T,>(endpoint: string, options: { page: number }) => {
  const response = await fetch(API_URL + endpoint + `?limit=${PAGE_LIMIT}&offset=${options.page * PAGE_LIMIT}`, {
    headers: API_HEADERS,
  });
  const result = await response.json();
  if (!response.ok) throw new Error((result as { code: string }).code);
  return result as {
    items: T[];
  } & Pagination;
};

export const deluxhost = {
  orders: {
    list: () => makeRequest<{ items: Order[] }>("orders"),
  },
  services: {
    list: () => makeRequest<{ items: Service[] }>("services"),
  },
  tickets: {
    list: (page: number) => makePaginatedRequest<Ticket>("tickets", { page }),
  },
};

export const OpenInDeluxHost = ({ route }: { route: string }) => {
  return (
    <Action.OpenInBrowser
      icon="extension_icon.png"
      title="Open in DeluxHost"
      url={`https://cloud.deluxhost.net/${route}`}
    />
  );
};
