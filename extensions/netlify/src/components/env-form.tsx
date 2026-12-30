import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from '@raycast/api';
import { useForm } from '@raycast/utils';
import { useState } from 'react';

import api from '../utils/api';
import { handleNetworkError, runWithToast } from '../utils/helpers';
import { EnvVar } from '../utils/interfaces';
import {
  CONTEXTS,
  EnvFormValues,
  SCOPES,
  toEnvVarInput,
  hasAnyValue,
  hasEnvChanged,
  toFormValues,
  usesSameValue,
} from '../utils/env';

const KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;

interface Props {
  accountId: string;
  siteId: string;
  env?: EnvVar;
  onSaved: () => void;
}

export default function EnvForm({ accountId, siteId, env, onSaved }: Props) {
  const { pop } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);

  const { handleSubmit, itemProps, values } = useForm<EnvFormValues>({
    async onSubmit(form) {
      if (isLoading) return;
      setIsLoading(true);
      const input = toEnvVarInput(form, env);
      const latest =
        env &&
        (await api
          .getEnvVar(accountId, siteId, env.key)
          .catch(handleNetworkError));
      if (env && !latest) {
        setIsLoading(false);
        return;
      }
      // An update replaces every value, so don't overwrite a change made since the form opened.
      if (env && latest && hasEnvChanged(env, latest)) {
        await showToast({
          style: Toast.Style.Failure,
          title: 'Variable changed on Netlify',
          message: 'Open it again to edit the latest values.',
        });
        onSaved();
        pop();
        return;
      }
      const saved = await runWithToast(
        env ? 'Updating variable' : 'Creating variable',
        env ? 'Updated variable' : 'Created variable',
        () =>
          env
            ? api.updateEnvVar(accountId, siteId, env.key, input)
            : api.createEnvVar(accountId, siteId, input),
        { message: input.key },
      );
      setIsLoading(false);
      if (saved) {
        onSaved();
        pop();
      }
    },
    initialValues: toFormValues(env),
    validation: {
      key(value) {
        if (env) return;
        if (!value) return 'The item is required';
        if (!KEY_PATTERN.test(value))
          return 'Use letters, digits and underscores, not starting with a digit';
      },
      scopes(value) {
        if (!value?.length) return 'Choose at least one scope';
        if (values.is_secret && value.includes('post-processing'))
          return 'Secrets cannot use the post processing scope';
      },
      all(value) {
        if (usesSameValue(values) && !value) return 'The item is required';
      },
      production() {
        if (!usesSameValue(values) && !hasAnyValue(values, env))
          return 'Set a value for at least one deploy context';
      },
    },
  });

  return (
    <Form
      navigationTitle={env ? env.key : 'New Variable'}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title={env ? 'Save Variable' : 'Create Variable'}
            icon={Icon.Check}
            onSubmit={handleSubmit}
          />
        </ActionPanel>
      }
    >
      {env ? (
        <Form.Description title="Key" text={env.key} />
      ) : (
        <Form.TextField title="Key" placeholder="API_KEY" {...itemProps.key} />
      )}
      {env ? (
        <Form.Description title="Secret" text={env.is_secret ? 'Yes' : 'No'} />
      ) : (
        <Form.Checkbox
          label="Contains secret values"
          info="Secret values can only be read by code running on Netlify, except the Local development value, which stays readable in the Netlify UI, API and CLI. You cannot remove this flag later."
          {...itemProps.is_secret}
        />
      )}
      <Form.TagPicker title="Scopes" {...itemProps.scopes}>
        {SCOPES.map(({ scope, title }) => (
          <Form.TagPicker.Item key={scope} value={scope} title={title} />
        ))}
      </Form.TagPicker>
      <Form.Separator />
      {!values.is_secret && (
        <Form.Checkbox
          label="Same value for all deploy contexts"
          info="Replaces every other value, including values set for a specific branch."
          {...itemProps.sameValue}
        />
      )}
      {usesSameValue(values) ? (
        <Form.TextArea
          title="Value"
          placeholder="The value for every deploy context"
          {...itemProps.all}
        />
      ) : (
        <>
          {!values.is_secret && (
            <Form.TextArea
              title="All other contexts"
              placeholder="The value for contexts left empty"
              info="Used by every deploy context below that is left empty."
              {...itemProps.all}
            />
          )}
          {CONTEXTS.map(({ context, title }) =>
            values.is_secret && context !== 'dev' ? (
              <Form.PasswordField
                key={context}
                title={title}
                placeholder="Secret value"
                {...itemProps[context]}
              />
            ) : (
              <Form.TextArea
                key={context}
                title={title}
                placeholder={
                  values.is_secret
                    ? 'Value'
                    : 'Leave empty to use the value above'
                }
                info={
                  values.is_secret
                    ? 'The Local development value of a secret stays readable in the Netlify UI, API and CLI.'
                    : 'Leave empty to use the All other contexts value.'
                }
                {...itemProps[context]}
              />
            ),
          )}
        </>
      )}
    </Form>
  );
}
