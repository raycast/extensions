import { CreateDNSRecord } from './interfaces';

export interface DNSFormValues {
  type: string;
  hostname: string;
  flag: string;
  tag: string;
  value: string;
  ttl: string;
  priority: string;
  weight: string;
  port: string;
  service?: string;
  protocol?: string;
}

const toNumber = (value?: string) => (value?.trim() ? Number(value) : null);

export function toCreateDNSRecord(values: DNSFormValues): CreateDNSRecord {
  const srvPrefix =
    values.type === 'SRV' ? `_${values.service}._${values.protocol}` : '';
  const name = values.hostname === '@' ? '' : values.hostname;
  return {
    type: values.type,
    hostname: [srvPrefix, name].filter(Boolean).join('.'),
    value: values.value,
    ttl: toNumber(values.ttl),
    priority: toNumber(values.priority),
    weight: toNumber(values.weight),
    port: toNumber(values.port),
    flag: toNumber(values.flag),
    tag: values.tag || null,
  };
}

export function integerError(
  value: string | undefined,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): string | undefined {
  if (!value?.trim()) return 'The item is required';
  const n = Number(value);
  if (!Number.isInteger(n)) return 'The item must be a whole number';
  if (n < min || n > max) return `The item must be between ${min} and ${max}`;
}
