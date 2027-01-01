import { EnvVar, EnvVarInput } from './interfaces';

type Scope = EnvVar['scopes'][number];

export const SCOPES: { scope: Scope; title: string }[] = [
  { scope: 'builds', title: 'Builds' },
  { scope: 'functions', title: 'Functions' },
  { scope: 'runtime', title: 'Runtime' },
  { scope: 'post-processing', title: 'Post processing' },
];

export const CONTEXTS = [
  { context: 'production', title: 'Production' },
  { context: 'deploy-preview', title: 'Deploy Previews' },
  { context: 'branch-deploy', title: 'Branch deploys' },
  { context: 'dev', title: 'Local development' },
] as const;

export type FormContext = (typeof CONTEXTS)[number]['context'];

export type EnvFormValues = {
  key: string;
  is_secret: boolean;
  scopes: string[];
  sameValue: boolean;
  all: string;
} & Record<FormContext, string>;

/** Netlify requires secrets to set each deploy context explicitly, so they never use the `all` context. */
export function usesSameValue(values: EnvFormValues): boolean {
  return values.sameValue && !values.is_secret;
}

const FORM_CONTEXTS = new Set<string>(CONTEXTS.map(({ context }) => context));

export function toFormValues(env?: EnvVar): EnvFormValues {
  const valueFor = (context: FormContext | 'all') =>
    env?.values.find((value) => value.context === context)?.value ?? '';
  return {
    key: env?.key ?? '',
    is_secret: env?.is_secret ?? false,
    scopes: env?.scopes ?? SCOPES.map(({ scope }) => scope),
    sameValue: !env || env.values.every((value) => value.context === 'all'),
    all: valueFor('all'),
    ...(Object.fromEntries(
      CONTEXTS.map(({ context }) => [context, valueFor(context)]),
    ) as Record<FormContext, string>),
  };
}

export function toEnvVarInput(
  values: EnvFormValues,
  env?: EnvVar,
): EnvVarInput {
  const replacesEveryContext = usesSameValue(values);
  // Values for contexts the form has no field for (like dev-server, or one
  // branch) are resent untouched, because an update replaces every value.
  const untouched = replacesEveryContext
    ? []
    : (env?.values ?? [])
        .filter(
          (value) =>
            value.context !== 'all' && !FORM_CONTEXTS.has(value.context),
        )
        .map(({ context, context_parameter, value }) => {
          // Saving without a hidden value would delete it on Netlify.
          if (value === undefined)
            throw new Error(`The ${context} value is hidden`);
          return { context, context_parameter, value };
        });
  const keepsEmptyAllValue =
    !replacesEveryContext &&
    !!env?.values.some((value) => value.context === 'all');
  const fallback =
    !values.is_secret && (values.all || keepsEmptyAllValue)
      ? [{ context: 'all' as const, value: values.all }]
      : [];
  return {
    key: env?.key ?? values.key,
    scopes: values.scopes as Scope[],
    is_secret: values.is_secret,
    values: replacesEveryContext
      ? fallback
      : [
          ...fallback,
          ...CONTEXTS.filter(
            ({ context }) =>
              values[context] ||
              env?.values.some((v) => v.context === context && v.value === ''),
          ).map(({ context }) => ({ context, value: values[context] })),
          ...untouched,
        ],
  };
}

export function hasEnvChanged(opened: EnvVar, current: EnvVar): boolean {
  const shape = (env: EnvVar) =>
    JSON.stringify({
      is_secret: env.is_secret,
      scopes: [...env.scopes].sort(),
      values: env.values
        .map((v) => JSON.stringify([v.context, v.context_parameter, v.value]))
        .sort(),
    });
  return shape(opened) !== shape(current);
}

export function hasAnyValue(values: EnvFormValues, env?: EnvVar): boolean {
  return toEnvVarInput(values, env).values.length > 0;
}
