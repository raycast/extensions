import axios, { AxiosError, AxiosInstance } from 'axios';

import {
  AgentRun,
  AgentRunSession,
  AuditLog,
  BuildHook,
  BuildStatus,
  Committer,
  CreateDNSRecord,
  DNSRecord,
  Deploy,
  DeployedBranch,
  Domain,
  DomainSearch,
  EnvVar,
  EnvVarInput,
  Member,
  Reviewer,
  Role,
  Site,
  Team,
  User,
} from './interfaces';
import { API_TOKEN } from './constants';
import { parseLinkHeader } from '@web3-storage/parse-link-header';

function path(strings: TemplateStringsArray, ...values: string[]): string {
  for (const value of values) {
    if (!value || value === '.' || value === '..') {
      throw new Error(`Invalid ID: "${value}"`);
    }
  }
  return strings.reduce(
    (out, str, i) =>
      out + str + (i < values.length ? encodeURIComponent(values[i]) : ''),
    '',
  );
}

class Api {
  netlify: AxiosInstance;

  constructor(apiToken: string) {
    this.netlify = axios.create({
      baseURL: 'https://api.netlify.com/api/v1',
      headers: {
        Authorization: `Bearer ${apiToken}`,
        'User-Agent': 'netlify-raycast-extension',
      },
    });
  }

  async getAgentRuns(site: string): Promise<AgentRun[]> {
    const { data } = await this.netlify.get<AgentRun[]>('/agent_runners', {
      params: { site_id: site, per_page: 50 },
    });
    return data.filter((run) => typeof run?.id === 'string' && run.id);
  }

  async getAgentRunSessions(id: string): Promise<AgentRunSession[]> {
    const { data } = await this.netlify.get<AgentRunSession[]>(
      path`/agent_runners/${id}/sessions`,
      { params: { order_by: 'desc', per_page: 100 } },
    );
    return data;
  }

  async getAgentRunDiff(id: string): Promise<string | null> {
    try {
      const { data } = await this.netlify.get<string>(
        path`/agent_runners/${id}/diff`,
        { params: { strip_binary: true }, responseType: 'text' },
      );
      return typeof data === 'string' ? data : null;
    } catch (e) {
      if ((e as AxiosError).response?.status === 404) return null;
      throw e;
    }
  }

  async stopAgentRun(id: string): Promise<void> {
    await this.netlify.post(path`/agent_runners/${id}/stop`);
  }

  async getAuditLog(team: string): Promise<AuditLog[]> {
    const { data } = await this.netlify.get<AuditLog[]>(
      path`/accounts/${team}/audit`,
      { params: { page: 1, per_page: 100 } },
    );
    return data;
  }

  async getCommitters(team: string): Promise<Committer[]> {
    const { data } = await this.netlify.get<Committer[]>(
      path`/${team}/committers`,
    );
    return data;
  }

  async getDeploys(
    site: string,
    page = 1,
    perPage = 50,
  ): Promise<{ data: Deploy[]; hasMore: boolean }> {
    const { data, headers } = await this.netlify.get<Deploy[]>(
      path`/sites/${site}/deploys`,
      { params: { page, per_page: perPage } },
    );
    return { data, hasMore: !!parseLinkHeader(headers.link)?.next };
  }

  async getDeploy(site: string, deploy: string): Promise<Deploy> {
    const { data } = await this.netlify.get<Deploy>(
      path`/sites/${site}/deploys/${deploy}`,
    );
    return data;
  }

  async triggerBuild(
    site: string,
    options: { clearCache?: boolean; branch?: string; title?: string } = {},
  ): Promise<{ id: string; deploy_id: string }> {
    const { data } = await this.netlify.post(
      path`/sites/${site}/builds`,
      null,
      {
        params: {
          clear_cache: options.clearCache || undefined,
          branch: options.branch || undefined,
          title: options.title || undefined,
        },
      },
    );
    return data;
  }

  async cancelDeploy(deploy: string): Promise<Deploy> {
    const { data } = await this.netlify.post(path`/deploys/${deploy}/cancel`);
    return data;
  }

  async restoreDeploy(site: string, deploy: string): Promise<Deploy> {
    const { data } = await this.netlify.post(
      path`/sites/${site}/deploys/${deploy}/restore`,
    );
    return data;
  }

  async rollbackSite(site: string): Promise<void> {
    await this.netlify.put(path`/sites/${site}/rollback`);
  }

  async lockDeploy(deploy: string): Promise<Deploy> {
    const { data } = await this.netlify.post(path`/deploys/${deploy}/lock`);
    return data;
  }

  async unlockDeploy(deploy: string): Promise<Deploy> {
    const { data } = await this.netlify.post(path`/deploys/${deploy}/unlock`);
    return data;
  }

  async getDeployedBranches(site: string): Promise<DeployedBranch[]> {
    const { data } = await this.netlify.get<DeployedBranch[]>(
      path`/sites/${site}/deployed-branches`,
    );
    return data;
  }

  async getBuildHooks(site: string): Promise<BuildHook[]> {
    const { data } = await this.netlify.get<BuildHook[]>(
      path`/sites/${site}/build_hooks`,
    );
    return data;
  }

  async createBuildHook(
    site: string,
    hook: { title: string; branch: string },
  ): Promise<BuildHook> {
    const { data } = await this.netlify.post(
      path`/sites/${site}/build_hooks`,
      hook,
    );
    return data;
  }

  async deleteBuildHook(site: string, id: string): Promise<void> {
    await this.netlify.delete(path`/sites/${site}/build_hooks/${id}`);
  }

  async triggerBuildHook(url: string): Promise<void> {
    if (!url.startsWith('https://api.netlify.com/build_hooks/')) {
      throw new Error(`Not a Netlify build hook URL: ${url}`);
    }
    await this.netlify.post(url, {});
  }

  async getBuildStatus(accountId: string): Promise<BuildStatus | undefined> {
    // The spec documents an array, but the API returns a single object.
    const { data } = await this.netlify.get<BuildStatus | BuildStatus[]>(
      path`/${accountId}/builds/status`,
    );
    return Array.isArray(data) ? data[0] : data;
  }

  async getEnvVars(site: string): Promise<EnvVar[]> {
    const { data } = await this.netlify.get<EnvVar[]>(path`/sites/${site}/env`);
    return data;
  }

  async getEnvVar(
    accountId: string,
    site: string,
    key: string,
  ): Promise<EnvVar> {
    const { data } = await this.netlify.get<EnvVar>(
      path`/accounts/${accountId}/env/${key}`,
      { params: { site_id: site } },
    );
    return data;
  }

  async createEnvVar(
    accountId: string,
    site: string,
    env: EnvVarInput,
  ): Promise<EnvVar[]> {
    const { data } = await this.netlify.post(
      path`/accounts/${accountId}/env`,
      [env],
      { params: { site_id: site } },
    );
    return data;
  }

  async updateEnvVar(
    accountId: string,
    site: string,
    key: string,
    env: EnvVarInput,
  ): Promise<EnvVar> {
    const { data } = await this.netlify.put(
      path`/accounts/${accountId}/env/${key}`,
      env,
      { params: { site_id: site } },
    );
    return data;
  }

  async deleteEnvVar(accountId: string, site: string, key: string) {
    await this.netlify.delete(path`/accounts/${accountId}/env/${key}`, {
      params: { site_id: site },
    });
  }

  async getDomains(team?: string): Promise<Domain[]> {
    const { data } = await this.netlify.get<Domain[]>('/dns_zones', {
      params: { account_slug: team || undefined },
    });
    return data;
  }

  async getDNSRecords(zoneId: string): Promise<DNSRecord[]> {
    const { data } = await this.netlify.get<DNSRecord[]>(
      path`/dns_zones/${zoneId}/dns_records`,
    );
    return data;
  }

  async createDNSRecord(
    zoneId: string,
    body: CreateDNSRecord,
  ): Promise<DNSRecord> {
    const { data } = await this.netlify.post(
      path`/dns_zones/${zoneId}/dns_records`,
      body,
    );
    return data;
  }

  async deleteDNSRecord(zoneId: string, recordId: string) {
    const { data } = await this.netlify.delete(
      path`/dns_zones/${zoneId}/dns_records/${recordId}`,
    );
    return data;
  }

  async searchDomains(query: string, team: string): Promise<DomainSearch[]> {
    const TLDs = ['com', 'org', 'net', 'dev', 'io'];
    const domains = query.includes('.')
      ? [query]
      : TLDs.map((tld) => `${query}.${tld}`);
    const results = await Promise.allSettled(
      domains.map((domain) =>
        this.netlify.get<DomainSearch>('/domains-next/search', {
          params: { account_id: team, domain },
        }),
      ),
    );
    if (
      results.every((r): r is PromiseRejectedResult => r.status === 'rejected')
    ) {
      throw results[0].reason;
    }
    return results.flatMap((r, i) =>
      r.status === 'fulfilled' ? [{ ...r.value.data, name: domains[i] }] : [],
    );
  }

  async buyDomain(domain: string, team: string): Promise<DomainSearch> {
    const body = { domain, account_id: team };
    const { data } = await this.netlify.post(`/domains-next`, body);
    return data;
  }

  async getMembers(team: string): Promise<Member[]> {
    const { data } = await this.netlify.get<Member[]>(path`/${team}/members`);
    return data;
  }

  async addMember(payload: {
    email: string;
    role: Role;
    site_access: 'all' | 'selected';
    site_ids: string[];
    team: string;
  }): Promise<Member[]> {
    const { team, ...rest } = payload;
    const { data } = await this.netlify.post(path`/${team}/members`, rest);
    return data;
  }

  async getReviewers(team: string): Promise<Reviewer[]> {
    try {
      const { data } = await this.netlify.get<Reviewer[]>(
        path`/${team}/reviewers`,
      );
      return data;
    } catch (e) {
      if ((e as AxiosError).response?.status === 404) return [];
      throw e;
    }
  }

  async getSites(
    query: string,
    team?: string,
    page = 1,
  ): Promise<{ data: Site[]; hasMore: boolean }> {
    const url = team ? path`/${team}/sites` : '/sites';
    const { data, headers } = await this.netlify.get<Site[]>(url, {
      params: {
        name: query,
        filter: 'all',
        sort_by: 'updated_at',
        page,
        per_page: 100,
        include_favorites: true,
      },
    });
    const parsed = parseLinkHeader(headers.link);
    const hasMore = !!parsed?.next;
    return { data, hasMore };
  }

  async getSite(site: string): Promise<Site> {
    const { data } = await this.netlify.get<Site>(path`/sites/${site}`);
    return data;
  }

  async getTeams(): Promise<Team[]> {
    const { data } = await this.netlify.get<Team[]>(`/accounts`);
    return data;
  }

  async getUser(): Promise<User> {
    const { data } = await this.netlify.get<User>(`/user`);
    return data;
  }

  async saveFavorites(favorites: string[]): Promise<User> {
    const { data } = await this.netlify.put<User>(`/user`, {
      favorite_sites: favorites,
    });
    return data;
  }
}

const api = new Api(API_TOKEN);

export default api;
