import api from '../utils/api';

type Input = {
  /** The Netlify site ID to get environment variables for. If you only know the site name, get the ID from the get-sites tool. */
  siteId: string;
};

export default async function ({ siteId }: Input) {
  return await api.getEnvVars(siteId);
}
