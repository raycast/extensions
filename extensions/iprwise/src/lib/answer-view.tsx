import {
  Action,
  ActionPanel,
  Detail,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  useNavigation,
} from '@raycast/api';
import type { ReactNode } from 'react';
import { type Answer, type Attorney, type Attorneys, SITE } from './client';
import { NOTE, toMarkdown } from './core';

/** Raycast reads \( \[ and $$ as the start of a formula, so signs are written as character references. */
const markdown = (text: string) =>
  toMarkdown(text).replace(/<https?:[^>]*>|\\(.)|[$&]/g, (hit, sign: string = hit) =>
    hit.startsWith('<') ? hit : `&#${sign.charCodeAt(0)};`,
  );

/** Copy, open in browser and new search, after the actions of the chosen row. */
function Actions({ text, children }: { text: string; children?: ReactNode }) {
  const { pop } = useNavigation();
  const links = [...new Set(text.match(/https?:\/\/[^\s<>"')\]]+/g))];
  // The answer of a public lookup ends with its page on iprwise.com.
  const page = links.at(-1);
  return (
    <ActionPanel>
      {children}
      <Action.CopyToClipboard title="Copy Answer" content={text} />
      {page && <Action.OpenInBrowser title="Open in Browser" url={page} />}
      <Action title="New Search" icon={Icon.MagnifyingGlass} shortcut={Keyboard.Shortcut.Common.New} onAction={pop} />
      {links.length > 1 && (
        <ActionPanel.Submenu title="Open Link…" icon={Icon.Link} shortcut={Keyboard.Shortcut.Common.Open}>
          {links.map((url) => (
            <Action.OpenInBrowser key={url} title={url.replace(/^https?:\/\//, '')} url={url} />
          ))}
        </ActionPanel.Submenu>
      )}
    </ActionPanel>
  );
}

function AttorneyList({ answer, text }: { answer: Attorneys; text: string }) {
  const section = (title: string, attorneys: Attorney[]) => (
    <List.Section title={title}>
      {attorneys.map(({ name, firm, city, titles, profileUrl }, i) => (
        <List.Item
          key={profileUrl ?? i}
          icon={Icon.Person}
          title={name}
          subtitle={[firm, city].filter(Boolean).join(', ')}
          accessories={titles ? [{ text: titles }] : []}
          keywords={[firm, city, titles].flatMap((x) => x?.match(/[\p{L}\d]+/gu) ?? [])}
          actions={
            <Actions text={text}>
              {profileUrl && <Action.OpenInBrowser title="Open Profile" url={profileUrl} />}
            </Actions>
          }
        />
      ))}
    </List.Section>
  );
  const { items, directoryUrl } = answer;
  return (
    <List
      navigationTitle={`IP Attorneys: ${answer.country} (${answer.iso})`}
      searchBarPlaceholder="Filter by name, firm or city"
    >
      <List.EmptyView
        icon={Icon.MagnifyingGlass}
        title={items.length ? 'Nobody matches this filter' : 'No record for this search yet'}
        actions={<Actions text={text} />}
      />
      {section(
        'Verified IPRwise members',
        items.filter((x) => x.verified === true),
      )}
      {section(
        'Directory records from public sources, not verified',
        items.filter((x) => x.verified !== true),
      )}
      {items.length > 0 && directoryUrl && (
        <List.Section title="Whole directory">
          <List.Item
            icon={Icon.Globe}
            title={directoryUrl.replace(/^https:\/\//, '')}
            subtitle={NOTE}
            actions={
              <Actions text={text}>
                <Action.OpenInBrowser title="Open Whole Directory" url={directoryUrl} />
              </Actions>
            }
          />
        </List.Section>
      )}
    </List>
  );
}

/** `text` is the answer as answerText writes it. The order of its days and warnings must stay as it is. */
export function AnswerView({ title, answer, text }: { title: string; answer: Answer; text: string }) {
  if (answer.type === 'attorneys') return <AttorneyList answer={answer} text={text} />;
  return <Detail navigationTitle={title} markdown={markdown(text)} actions={<Actions text={text} />} />;
}

/** Shown when the API key is missing or was not accepted. */
export function KeyView({ message }: { message: string }) {
  return (
    <Detail
      navigationTitle="API Key Needed"
      markdown={markdown(message)}
      actions={
        <ActionPanel>
          <Action title="Open Extension Preferences" icon={Icon.Key} onAction={openExtensionPreferences} />
          <Action.OpenInBrowser title="Create Free API Key" url={`${SITE}/ai`} />
        </ActionPanel>
      }
    />
  );
}
