import api from '../utils/api';

type Input = {
  /** The domain's DNS zone ID: the `id` that get-domains returns for the domain. Call get-domains first when you only know the domain name. */
  zoneId: string;
};

export default async function ({ zoneId }: Input) {
  return await api.getDNSRecords(zoneId);
}
