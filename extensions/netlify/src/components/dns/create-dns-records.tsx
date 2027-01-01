import {
  Action,
  ActionPanel,
  Form,
  Icon,
  Toast,
  showToast,
  useNavigation,
} from '@raycast/api';
import { FormValidation, useForm } from '@raycast/utils';
import { useState } from 'react';
import { Domain } from '../../utils/interfaces';
import {
  DNSFormValues,
  integerError,
  toCreateDNSRecord,
} from '../../utils/dns';
import api from '../../utils/api';
import { handleNetworkError } from '../../utils/helpers';
import { DNS_RECORD_TYPES } from '../../utils/constants';

interface CreateDNSRecordComponentProps {
  domain: Domain;
  onDNSRecordCreated: () => void;
}
export default function CreateDNSRecordComponent({
  domain,
  onDNSRecordCreated,
}: CreateDNSRecordComponentProps) {
  const { pop } = useNavigation();
  const [isLoading, setIsLoading] = useState(false);

  const { handleSubmit, itemProps, values } = useForm<DNSFormValues>({
    async onSubmit(values) {
      setIsLoading(true);

      const { type } = values;
      const body = toCreateDNSRecord(values);
      try {
        await showToast({
          title: `Creating ${values.type} record`,
          style: Toast.Style.Animated,
        });
        await api.createDNSRecord(domain.id, body);
        await showToast({
          title: `${type} record created`,
        });
        onDNSRecordCreated();
        pop();
      } catch (e) {
        handleNetworkError(e);
      } finally {
        setIsLoading(false);
      }
    },
    initialValues: {
      hostname: '@',
    },
    validation: {
      type: FormValidation.Required,
      hostname(value) {
        if (!value) return 'The item is required';
        else if (values.type === 'CNAME' && value === '@')
          return 'Different hostname is required';
      },
      flag(value) {
        if (values.type === 'CAA') return integerError(value, 0, 255);
      },
      tag(value) {
        if (values.type === 'CAA') {
          if (!value) return 'The item is required';
        }
      },
      value: FormValidation.Required,
      ttl(value) {
        if (value) return integerError(value, 1);
      },
      priority(value) {
        if (values.type === 'MX' || values.type === 'SRV')
          return integerError(value, 0, 65535);
      },
      port(value) {
        if (values.type === 'SRV') return integerError(value, 0, 65535);
      },
      service(value) {
        if (values.type === 'SRV') {
          if (!value) return 'The item is required';
        }
      },
      protocol(value) {
        if (values.type === 'SRV') {
          if (!value) return 'The item is required';
        }
      },
      weight(value) {
        if (values.type === 'SRV') return integerError(value, 0, 65535);
      },
    },
  });

  return (
    <Form
      navigationTitle="New DNS Record"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Create Record"
            onSubmit={handleSubmit}
            icon={Icon.Check}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Domain" text={domain.name} />
      <Form.Dropdown title="Record type" {...itemProps.type}>
        {Object.keys(DNS_RECORD_TYPES).map((type) => (
          <Form.Dropdown.Item key={type} title={type} value={type} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        title="Name"
        info={`@ will automatically set ${domain.name} as the host name`}
        {...itemProps.hostname}
      />
      {values.type !== 'SRV' ? (
        <>
          <Form.Description
            text={
              values.type === 'CNAME'
                ? `A subdomain, like www or ftp - we automatically append ${domain.name}`
                : `@ will automatically set ${domain.name} as the host name`
            }
          />
          {values.type === 'MX' && (
            <Form.TextField
              title="Priority"
              placeholder="Priority"
              info="The priority of the target host, lower value means more preferred"
              {...itemProps.priority}
            />
          )}
          {values.type === 'CAA' && (
            <>
              <Form.TextField
                title="Flag"
                placeholder="0 to 255"
                {...itemProps.flag}
              />
              <Form.TextField
                title="Tag"
                placeholder="issue, issuewild, issuemail, iodef"
                info="The identifier of the property represented by the record. Options: issue, issuewild, issuemail or iodef"
                {...itemProps.tag}
              />
            </>
          )}
          {['CAA', 'SPF', 'TXT'].includes(values.type) ? (
            <Form.TextArea
              title="Value"
              placeholder="Value"
              {...itemProps.value}
            />
          ) : (
            <Form.TextField
              title="Value"
              placeholder="Value"
              {...itemProps.value}
            />
          )}
          {values.type && (
            <Form.Description
              text={
                DNS_RECORD_TYPES[values.type as keyof typeof DNS_RECORD_TYPES]
              }
            />
          )}
        </>
      ) : (
        <>
          <Form.TextField
            title="Service"
            info="The symbolic name of the desired service; this is usually sip"
            placeholder="sip"
            {...itemProps.service}
          />
          <Form.TextField
            title="Protocol"
            info="The transport protocol of the desired service; this is usually either TCP or UDP"
            placeholder="tcp, udp"
            {...itemProps.protocol}
          />
          <Form.TextField
            title="Priority"
            placeholder="Priority"
            info="The priority of the target host, lower value means more preferred"
            {...itemProps.priority}
          />
          <Form.TextField
            title="Weight"
            info="A relative weight for records with the same priority, higher value means more preferred"
            {...itemProps.weight}
          />
          <Form.TextField
            title="Port"
            info="The TCP or UDP port on which the service is found"
            {...itemProps.port}
          />
          <Form.TextField
            title="Target"
            info="The TCP or UDP port on which the service is found"
            {...itemProps.value}
          />
        </>
      )}
      <Form.TextField
        title="TTL"
        placeholder="TTL in seconds (optional)"
        info="The amount of time the record is allowed to be cached by a resolver"
        {...itemProps.ttl}
      />
    </Form>
  );
}
