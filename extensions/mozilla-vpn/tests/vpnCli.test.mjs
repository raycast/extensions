import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  createVpnClient,
  describeState,
  parseServers,
  parseStatus,
} from '../src/utils/vpnCli.ts';

// A stand-in for the Mozilla VPN CLI. It logs calls, fails if two overlap, and
// hangs as many times as the "hangs" file says ("late" = after its output).
const FAKE_CLI = `#!/bin/bash
cd "$(dirname "$0")"
echo "$*" >> calls
if ! mkdir running 2>/dev/null; then echo overlap >> overlaps; fi
n=$(cat hangs 2>/dev/null || echo 0)
hang() { if [ "$n" -gt 0 ]; then echo $((n-1)) > hangs; rmdir running; exec sleep 60; fi; }
[ -f late ] || hang
code=0
case "$1" in
  status) printf 'User status: authenticated\\nServer country: %s\\nServer city: %s\\nVPN state: %s\\n' "UK" "$(cat city)" "$(cat state)";;
  servers) [ "$2" = --cache ] || echo Random > city # the real CLI does this
    printf -- '- Country: UK (code: gb)\\n  - City: London (lon)\\n    - Server: gb-lon-wg-001\\n';;
  select) echo London > city;;
  activate) if [ -f flaky ]; then rm flaky; echo "The VPN tunnel activation failed"; code=1
    elif [ -f broken ]; then echo "The VPN tunnel activation failed"; code=1
    elif [ "$(cat state)" = on ]; then echo "The VPN tunnel is already active"; code=1; else echo on > state; fi;;
  deactivate) echo off > state;;
esac
sleep 0.05
[ -f late ] && hang
rmdir running 2>/dev/null
exit $code
`;

function setup(t, files = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vpn-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const write = (name, value) => fs.writeFileSync(path.join(dir, name), value);
  fs.writeFileSync(path.join(dir, 'cli'), FAKE_CLI, { mode: 0o755 });
  for (const [name, value] of Object.entries({
    state: 'off',
    city: 'Manchester',
    ...files,
  }))
    write(name, value);
  const read = (name) =>
    fs.existsSync(path.join(dir, name))
      ? fs.readFileSync(path.join(dir, name), 'utf8').trim().split('\n')
      : [];
  const options = {
    binary: path.join(dir, 'cli'),
    lockPath: path.join(dir, 'lock'),
    readTimeoutMs: 700,
    actionTimeoutMs: 700,
    settleTimeoutMs: 400,
    pollIntervalMs: 50,
  };
  return { client: createVpnClient(options), options, read };
}

const london = {
  cityName: 'London',
  cityCode: 'lon',
  servers: ['gb-lon-wg-001'],
};

test('parses real 2.41 status output', () => {
  const status = parseStatus(
    'User status: authenticated\nServer country code: us\nServer country: USA\nServer city: Phoenix, AZ\nVPN state: off\n'
  );
  assert.deepEqual(status, {
    state: 'off',
    isActive: false,
    isAuthenticated: true,
    serverCity: 'Phoenix, AZ',
    serverCountry: 'USA',
  });
  assert.equal(
    parseStatus('User status: not authenticated\n').isAuthenticated,
    false
  );
});

test('parses servers and describes in-between states', () => {
  const [country] = parseServers(
    '- Country: USA (code: us)\n  - City: Seattle, WA (sea)\n    - Server: us-sea-wg-001\n'
  );
  assert.equal(country.cities[0].cityName, 'Seattle, WA');
  assert.deepEqual(country.cities[0].servers, ['us-sea-wg-001']);
  assert.equal(describeState('connecting').kind, 'busy');
  assert.equal(describeState('connection-error').kind, 'problem');
});

test('kills a hung call and retries', async (t) => {
  const { client, read } = setup(t, { hangs: '1' });
  assert.equal((await client.getStatus()).state, 'off');
  assert.equal(read('calls').length, 2);
});

test('uses complete output from a call that hangs on exit', async (t) => {
  const { client, read } = setup(t, { hangs: '1', late: '' });
  assert.equal((await client.getStatus()).serverCity, 'Manchester');
  assert.equal(read('calls').length, 1);
});

test('gives up with an error when every attempt hangs', async (t) => {
  const { client } = setup(t, { hangs: '9' });
  await assert.rejects(client.getStatus(), /did not respond/);
});

test('simultaneous status calls share one process', async (t) => {
  const { client, read } = setup(t);
  await Promise.all([client.getStatus(), client.getStatus()]);
  assert.equal(read('calls').length, 1);
});

test('separate commands never overlap', async (t) => {
  const { client, options, read } = setup(t);
  const other = createVpnClient(options);
  await Promise.all([
    client.getStatus(),
    other.getStatus(),
    other.getServers(),
    client.getServers(),
  ]);
  assert.equal(read('calls').length, 4);
  assert.deepEqual(read('overlaps'), []);
});

test('connects, and treats "already active" as success', async (t) => {
  const { client } = setup(t);
  assert.equal((await client.setActive(true)).isActive, true);
  assert.equal((await client.setActive(true)).isActive, true);
});

test('reports a failed connection instead of claiming success', async (t) => {
  const { client } = setup(t, { broken: '' });
  await assert.rejects(client.setActive(true), /activation failed/);
});

test('changing server reconnects only when needed', async (t) => {
  const off = setup(t);
  const status = await off.client.changeServer(london);
  assert.equal(status.isActive, false);
  assert.equal(status.serverCity, 'London');

  const on = setup(t, { state: 'on' });
  assert.equal((await on.client.changeServer(london)).isActive, true);
  assert.deepEqual(
    on.read('calls').filter((call) => call !== 'status'),
    ['select gb-lon-wg-001', 'deactivate', 'activate']
  );
});

test('listing servers does not change the selected server', async (t) => {
  const { client } = setup(t);
  await client.getServers();
  assert.equal((await client.getStatus()).serverCity, 'Manchester');
});

test('ignores server names that could be read as options', () => {
  const [country] = parseServers(
    '- Country: UK (code: gb)\n  - City: London (lon)\n    - Server: --testing\n    - Server: gb-lon-wg-001\n'
  );
  assert.deepEqual(country.cities[0].servers, ['gb-lon-wg-001']);
});

test('retries the reconnect after switching', async (t) => {
  const { client } = setup(t, { state: 'on', flaky: '' });
  assert.equal((await client.changeServer(london)).isActive, true);
});

test('says the VPN is off when it cannot reconnect', async (t) => {
  const { client } = setup(t, { state: 'on', broken: '' });
  await assert.rejects(client.changeServer(london), /VPN is now OFF/);
});

test('a missing app is an error, not a hang', async (t) => {
  const { options } = setup(t);
  const client = createVpnClient({ ...options, binary: '/nope' });
  await assert.rejects(client.getStatus(), /ENOENT/);
});
