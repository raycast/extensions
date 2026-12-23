import { getPreferenceValues } from '@raycast/api';
import axios from 'axios';
import { Agent } from 'node:http';
import { isIPv6 } from 'node:net';

const apiClient = axios.create({
  timeout: 2000,
  // AnkiConnect closes each connection without advertising Connection: close.
  httpAgent: new Agent({ keepAlive: false }),
});

apiClient.interceptors.request.use(config => {
  const preferences = getPreferenceValues<Preferences>();
  const host = preferences.host?.trim() || '127.0.0.1';
  const port = preferences.port?.trim() || '8765';
  const address = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  const ipv6 = isIPv6(address);
  if (!ipv6 && !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?$/i.test(host)) {
    throw new Error(
      'Enter an AnkiConnect hostname or IP address without a protocol, path or port.'
    );
  }
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error('Enter an AnkiConnect port between 1 and 65535.');
  }
  config.baseURL = `http://${ipv6 ? `[${address}]` : host}:${port}/`;
  return config;
});

export default apiClient;
