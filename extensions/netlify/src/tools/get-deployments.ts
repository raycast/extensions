import api from '../utils/api';

type Input = {
  /** The Netlify site ID to get deploys for. If you only know the site name, get the ID from the get-sites tool. */
  siteId: string;
};

export default async function ({ siteId }: Input) {
  return (await api.getDeploys(siteId)).data;
}
