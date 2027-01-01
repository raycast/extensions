import {
  ActionPanel,
  Action,
  Form,
  Icon,
  Image,
  List,
  popToRoot,
  showHUD,
} from '@raycast/api';
import { useForm, usePromise } from '@raycast/utils';
import { useEffect, useState } from 'react';

import api from './utils/api';
import { handleNetworkError, humanRole, isValidEmail } from './utils/helpers';
import { useTeams } from './utils/hooks';
import { Role, Team } from './utils/interfaces';
import { OpenOnNetlify } from './components/actions';

interface FormValues {
  email: string;
  role: string;
  site_access: boolean;
  site_ids: string[];
}

const LEAST_PRIVILEGED_FIRST: Role[] = [
  'Reviewer',
  'Developer',
  'Collaborator',
  'Owner',
];

const initialValues: FormValues = {
  email: '',
  role: 'Owner',
  site_access: true,
  site_ids: [],
};
const DELIMITER = /[,\n]/;
const parseEmails = (text?: string) =>
  (text || '')
    .split(DELIMITER)
    .map((email) => email.trim())
    .filter(Boolean);
const SAML_ENFORCED = ['enforced_strict', 'enforced_with_fallback'];

export default function Command() {
  const [isLoading, setLoading] = useState<boolean>(false);

  const { isLoadingTeams, teamsError, teams, teamSlug, setTeamSlug } = useTeams(
    { scoped: false },
  );
  useEffect(() => {
    if (teamsError) handleNetworkError(teamsError);
  }, [teamsError]);

  const invitableTeams = teams.filter(canInvite);
  const team =
    invitableTeams.find((t) => t.slug === teamSlug)?.slug ??
    invitableTeams[0]?.slug;

  const { data: sites = [], isLoading: isLoadingSites } = usePromise(
    async (team: string) => (await api.getSites('', team)).data,
    [team ?? ''],
    { execute: !!team },
  );

  function canInvite(team: Team) {
    return (
      // Only Owners can invite; the API no longer returns user_capabilities.
      team.role === 'Owner' &&
      (!SAML_ENFORCED.includes(team.enforce_saml) || team.org_saml_enabled)
    );
  }

  async function onSubmit(form: FormValues) {
    if (!team) return;
    setLoading(true);
    const role = form.role as Role;
    const site_access = form.site_access ? 'all' : 'selected';
    const emails = parseEmails(form.email);
    const results = await Promise.allSettled(
      emails.map((email) =>
        api.addMember({ ...form, email, role, site_access, team }),
      ),
    );
    setLoading(false);
    const failed = results.flatMap((r, i) =>
      r.status === 'rejected' ? [emails[i]] : [],
    );
    if (failed.length === 0) {
      showHUD(`✉️ Invitation${emails.length === 1 ? '' : 's'} sent`);
      popToRoot();
      return;
    }
    handleNetworkError(
      results.find((r): r is PromiseRejectedResult => r.status === 'rejected')
        ?.reason,
    );
    if (failed.length < emails.length) {
      setValue('email', failed.join('\n'));
    }
  }

  function validateEmail(value?: string): string | undefined {
    const emails = parseEmails(value);
    if (emails.length === 0) return 'This field is required.';
    if (!emails.every(isValidEmail)) {
      return emails.length === 1
        ? 'Not a valid email.'
        : 'Some of these are invalid.';
    }
  }

  const { handleSubmit, itemProps, values, reset, setValue } =
    useForm<FormValues>({
      onSubmit,
      initialValues,
      validation: {
        email: validateEmail,
      },
    });

  useEffect(() => {
    const allowed = teams.find((t) => t.slug === team)?.roles_allowed ?? [];
    const role =
      LEAST_PRIVILEGED_FIRST.find((r) => allowed.includes(r)) ??
      initialValues.role;
    reset({ ...initialValues, role });
  }, [team]);

  const numInvites = parseEmails(values.email).length;
  const s = numInvites === 1 ? '' : 's';
  const submitButtonLabel =
    numInvites > 0 ? `Invite ${numInvites} ${values.role}${s}` : 'Send Invites';

  if (!isLoadingTeams && invitableTeams.length === 0) {
    return (
      <List>
        <List.EmptyView
          icon={Icon.Warning}
          title="You're not allowed to invite team members"
          description="Sorry, you don't have sufficient permissions on your existing teams."
          actions={
            <ActionPanel>
              <OpenOnNetlify
                title="Create a New Team"
                url={'https://app.netlify.com/teams/new'}
              />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <Form
      isLoading={isLoadingTeams || isLoadingSites || isLoading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Envelope}
            title={submitButtonLabel}
            onSubmit={handleSubmit}
          />
          <OpenOnNetlify
            icon={Icon.TwoPeople}
            shortcut={{ key: 'd', modifiers: ['cmd'] }}
            title="Learn About Roles"
            url={
              'https://docs.netlify.com/manage/workspaces-and-account/members/roles-and-permissions/'
            }
          />
        </ActionPanel>
      }
    >
      <Form.Description text="On legacy plans, Netlify updates your billing as you add and remove team members." />
      <Form.Dropdown
        id="team"
        info="Only team owners can invite new members. Teams that enforce SAML single sign-on are left out."
        title="Add to team"
        value={team}
        onChange={setTeamSlug}
      >
        {[...invitableTeams]
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((team) => (
            <Form.Dropdown.Item
              key={team.slug}
              value={team.slug}
              title={team.name}
              icon={{
                source: team.team_logo_url
                  ? team.team_logo_url
                  : 'team-placeholder.png',
                mask: Image.Mask.RoundedRectangle,
              }}
            />
          ))}
      </Form.Dropdown>
      <Form.TextArea
        autoFocus
        info="New team members will get an email with a link to accept the invitation. You can enter several email addresses separated by commas or newlines."
        title="Email address(es)"
        {...itemProps.email}
      />
      <Form.Dropdown
        title="Role"
        info="A person’s role determines their permissions. Learn more about roles in the Netlify docs."
        {...itemProps.role}
      >
        {(teams || [])
          .find(({ slug }) => slug === team)
          ?.roles_allowed.map((role) => (
            <Form.Dropdown.Item
              key={role}
              title={humanRole(role)}
              value={role}
            />
          ))}
      </Form.Dropdown>
      {teams.length > 0 && values.role !== 'Owner' && (
        <Form.Checkbox
          title="What sites can they access?"
          label="All sites (including future sites)"
          {...itemProps.site_access}
        />
      )}
      {teams.length > 0 && values.role !== 'Owner' && !values.site_access && (
        <Form.TagPicker
          info={`Select the sites that ${
            numInvites === 1 ? 'this team member' : 'these team members'
          } can access.`}
          title="Select specific sites"
          {...itemProps.site_ids}
        >
          {sites.map((site) => (
            <Form.TagPicker.Item
              key={site.id}
              value={site.id}
              title={site.name}
            />
          ))}
        </Form.TagPicker>
      )}
    </Form>
  );
}
