import { api } from "../lib/api";

type Input = {
  /** The whole link, exactly as the user gave it */
  url: string;
};

export default ({ url }: Input) => api.link(url.trim());
