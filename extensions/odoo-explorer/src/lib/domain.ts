import { Domain, DomainCondition, FieldMeta, FilterConfig, ModelConfig } from "./types";

export function isDomainOperator(term: DomainCondition | string): term is string {
  return typeof term === "string";
}

/**
 * Combines domains with an explicit AND prefix chain so domains that already
 * start with `|` operators keep their intended grouping.
 */
export function combineDomains(domains: Domain[]): Domain {
  const nonEmpty = domains.filter((domain) => domain.length > 0);
  if (nonEmpty.length === 0) {
    return [];
  }
  if (nonEmpty.length === 1) {
    return [...nonEmpty[0]];
  }
  const operators: string[] = Array.from({ length: nonEmpty.length - 1 }, () => "&");
  return [...operators, ...nonEmpty.flat()];
}

/**
 * Builds an OR domain matching any of the given fields with `ilike`.
 * Returns an empty domain for blank queries.
 */
export function buildSearchDomain(searchFields: string[], query: string): Domain {
  const term = query.trim();
  if (!term || searchFields.length === 0) {
    return [];
  }
  const conditions: DomainCondition[] = searchFields.map((field) => [field, "ilike", term]);
  if (conditions.length === 1) {
    return [conditions[0]];
  }
  const operators: string[] = Array.from({ length: conditions.length - 1 }, () => "|");
  return [...operators, ...conditions];
}

export function filterDomainSupported(domain: Domain, meta: Record<string, FieldMeta>): boolean {
  for (const term of domain) {
    if (typeof term === "string") {
      continue;
    }
    const [field, operator, value] = term;
    const baseField = field.split(".")[0];
    const fieldMeta = meta[baseField];
    if (!fieldMeta) {
      return false;
    }
    if (field.includes(".")) {
      continue;
    }
    if (fieldMeta.type === "selection" && fieldMeta.selection && fieldMeta.selection.length > 0) {
      const keys = new Set(fieldMeta.selection.map(([key]) => key));
      if (operator === "=" || operator === "!=") {
        if (!keys.has(String(value))) {
          return false;
        }
      } else if (operator === "in") {
        if (!Array.isArray(value) || !value.some((item) => keys.has(String(item)))) {
          return false;
        }
      }
    }
  }
  return true;
}

export function getAvailableFilters(config: ModelConfig, meta?: Record<string, FieldMeta>): FilterConfig[] {
  if (!meta || Object.keys(meta).length === 0) {
    return config.filters;
  }
  const supported = config.filters.filter((filter) => filterDomainSupported(filter.domain, meta));
  return supported.length > 0 ? supported : config.filters.slice(0, 1);
}

export function getFilter(config: ModelConfig, filterKey: string | undefined): FilterConfig {
  return config.filters.find((filter) => filter.key === filterKey) ?? config.filters[0];
}

export function buildRecordDomain(config: ModelConfig, query: string, filterKey: string | undefined): Domain {
  const filter = getFilter(config, filterKey);
  return combineDomains([filter?.domain ?? [], buildSearchDomain(config.searchFields, query)]);
}
