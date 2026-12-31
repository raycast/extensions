import { failToast, onErrorToast } from "@chrismessina/raycast-kit";
import { escapeMarkdown, link } from "@chrismessina/raycast-markdown-kit";
import type { ReactNode } from "react";
import { Action, ActionPanel, Detail, Icon, open, showToast, Toast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { fetchConversations, fetchOrganization, fetchPerson, type PersonReference } from "../lib/api";
import { absolute, escapeMd, organizationIdFromPath, personIdFromPath, personUrl, profilePhoto } from "../lib/inbox";
import { detailMetadata, favicon, host, type Content, type MetaItem } from "../lib/meta";
import type { OrganizationDetail, PersonDetail, SectionItem } from "../lib/types";
import { ErrorActions } from "./error-view";
import { FavoriteAction } from "./favorite";
import { FundingView } from "./funding";
import { JobsView } from "./jobs";

const dates = (start: string | null, end: string | null) =>
  start || end ? ` (${escapeMd([start, end].filter(Boolean).join(" – "))})` : "";

export const personName = (p: PersonDetail) => p.displayName || p.name || p.handle || "Person";

export function personContent(p: PersonDetail, { photo = false } = {}): Content {
  const featured = p.featured ?? [];
  const experiences = p.experiences ?? [];
  const education = p.education ?? [];
  const name = escapeMd(personName(p));
  const md = [`# ${name}`];
  const image = photo ? profilePhoto(p.imageUrl) : null;
  if (image) md.unshift(image);
  if (p.headline) md.push(`*${escapeMd(p.headline)}*`);
  // Cosign writes a bio to follow the name ("leads ecosystem at…"), so a lowercase start gets the name in front.
  if (p.bio) md.push(`${/^\p{Ll}/u.test(p.bio) ? `${name} ` : ""}${escapeMarkdown(p.bio.trim())}`);
  if (featured.length) {
    md.push(
      "## Featured",
      featured
        .map(
          (f) =>
            `- ${link(f.title, f.canonicalUrl ?? f.sourceUrl)}${f.description ? ` — ${escapeMd(f.description)}` : ""}`,
        )
        .join("\n"),
    );
  }
  if (experiences.length) {
    md.push(
      "## Experience",
      experiences
        .map(
          (e) =>
            `- **${escapeMd(e.position ?? e.title)}** · ${escapeMd(e.organizationName)}${dates(e.startDate, e.endDate)}${
              e.description ? `\n  ${escapeMd(e.description)}` : ""
            }`,
        )
        .join("\n"),
    );
  }
  if (education.length) {
    md.push(
      "## Education",
      education
        .map((e) => `- ${escapeMd([e.school, e.degree, e.graduationYear].filter(Boolean).join(" · "))}`)
        .join("\n"),
    );
  }
  if (p.cosignedBy.length) {
    md.push(
      "## Cosigned by",
      p.cosignedBy.map((c) => `> ${escapeMd(c.quote ?? "")}\n>\n> — ${escapeMd(c.name)}`).join("\n\n"),
    );
  }
  if (p.cosigned.length) {
    md.push(
      "## Cosigned",
      p.cosigned.map((c) => `> ${escapeMd(c.quote ?? "")}\n>\n> — for ${escapeMd(c.name)}`).join("\n\n"),
    );
  }

  const meta: MetaItem[] = [];
  if (p.city) meta.push({ kind: "label", title: "City", text: p.city });
  meta.push({ kind: "label", title: "Cosigned by", text: String(p.cosignedByCount) });
  meta.push({ kind: "label", title: "Cosigned", text: String(p.cosignedCount) });
  meta.push({ kind: "separator" });
  const url = personUrl(p.profileUrl, p.personIdentityId);
  meta.push({ kind: "link", title: "Cosign", text: p.handle ? `@${p.handle}` : "Profile", target: url });
  if (p.websiteUrl) meta.push({ kind: "link", title: "Website", text: host(p.websiteUrl), target: p.websiteUrl });
  if (p.linkedinUrl) meta.push({ kind: "link", title: "LinkedIn", text: "LinkedIn", target: p.linkedinUrl });
  return { markdown: md.join("\n\n"), meta };
}

const isFounder = (person: SectionItem) => /founder/i.test(person.detail ?? "");

const sectionItems = (o: OrganizationDetail, title: string) => o.sections.find((s) => s.title === title)?.items ?? [];

export function organizationContent(o: OrganizationDetail): Content {
  const md = [`# ${escapeMd(o.name)}`];
  if (o.tagline) md.push(`*${escapeMd(o.tagline)}*`);
  if (o.about) md.push(escapeMarkdown(o.about.trim()));
  const people = sectionItems(o, "People");
  const founders = people.filter(isFounder);
  const others = people.filter((p) => !isFounder(p));
  const line = (p: SectionItem) => `- **${escapeMd(p.name)}**${p.detail ? ` — ${escapeMd(p.detail)}` : ""}`;
  if (founders.length) md.push("## Founders", founders.map(line).join("\n"));
  if (others.length) md.push("## People", others.map(line).join("\n"));

  const meta: MetaItem[] = [];
  for (const fact of sectionItems(o, "Details")) {
    if (fact.detail) meta.push({ kind: "label", title: fact.name, text: fact.detail });
  }
  const investors = sectionItems(o, "Investors").map((i) => i.name);
  if (investors.length) meta.push({ kind: "tags", title: "Investors", tags: [...new Set(investors)] });
  meta.push({ kind: "separator" });
  if (o.websiteUrl) meta.push({ kind: "link", title: "Website", text: host(o.websiteUrl), target: o.websiteUrl });
  meta.push({ kind: "link", title: "Cosign", text: "Profile", target: o.url });
  return { markdown: md.join("\n\n"), meta };
}

/**
 * Opens the existing Cosign thread with this person, or their profile when there is none. Cosign exposes no compose
 * URL. The inbox is read on press, not when a profile opens, so browsing profiles costs no extra call.
 */
function MessageAction({ person: p }: { person: PersonDetail }) {
  return (
    <Action
      title="Message on Cosign"
      icon={Icon.Envelope}
      onAction={async () => {
        const toast = await showToast({ style: Toast.Style.Animated, title: "Finding your conversation…" });
        try {
          const threads = await fetchConversations();
          const thread = threads.find((c) => personIdFromPath(c.counterpart.profileUrl) === p.personIdentityId);
          toast.style = Toast.Style.Success;
          toast.title = thread ? "Opening the conversation" : "No conversation yet; opening the profile";
          await open(thread ? absolute(thread.url) : personUrl(p.profileUrl, p.personIdentityId));
        } catch (error) {
          failToast(toast, error, { title: "Couldn’t open the conversation" });
        }
      }}
    />
  );
}

export function PersonActions({ person: p, full = false }: { person: PersonDetail; full?: boolean }) {
  const seen = new Set<string>();
  const companies = (p.experiences ?? []).filter((e) => {
    if (!e.organizationIdentityId || seen.has(e.organizationIdentityId)) return false;
    seen.add(e.organizationIdentityId);
    return true;
  });
  // A person can cosign the same profile more than once; list each once.
  const cosignPeople = (list: PersonDetail["cosignedBy"]) =>
    list
      .filter((c, i) => list.findIndex((o) => o.personIdentityId === c.personIdentityId) === i)
      .map((c) => (
        <Action.Push
          key={c.personIdentityId}
          title={c.name}
          target={<PersonView personIdentityId={c.personIdentityId} />}
        />
      ));
  const name = personName(p);
  const url = personUrl(p.profileUrl, p.personIdentityId);

  return (
    <>
      <ActionPanel.Section>
        {!full ? (
          <Action.Push
            title="Show Full Profile"
            icon={Icon.Person}
            target={<PersonView personIdentityId={p.personIdentityId} />}
          />
        ) : null}
        <Action.OpenInBrowser url={url} />
        {p.websiteUrl ? (
          <Action.OpenInBrowser title="Open Website" url={p.websiteUrl} icon={favicon(p.websiteUrl)} />
        ) : null}
        {p.linkedinUrl ? (
          <Action.OpenInBrowser title="Open LinkedIn" url={p.linkedinUrl} icon={favicon(p.linkedinUrl)} />
        ) : null}
        <Action.CopyToClipboard title="Copy Profile URL" content={url} />
        <MessageAction person={p} />
        <FavoriteAction kind="people" id={p.personIdentityId} name={name} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Explore">
        {companies.length ? (
          <ActionPanel.Submenu title="Companies" icon={Icon.Building}>
            {companies.map((e) => (
              <Action.Push
                key={e.organizationIdentityId}
                title={`${e.organizationName ?? "Company"}${e.position ? ` — ${e.position}` : ""}`}
                target={<OrganizationView organizationIdentityId={e.organizationIdentityId!} />}
              />
            ))}
          </ActionPanel.Submenu>
        ) : null}
        {p.cosignedBy.length ? (
          <ActionPanel.Submenu title="Cosigned by" icon={Icon.TwoPeople}>
            {cosignPeople(p.cosignedBy)}
          </ActionPanel.Submenu>
        ) : null}
        {p.cosigned.length ? (
          <ActionPanel.Submenu title="Cosigned" icon={Icon.TwoPeople}>
            {cosignPeople(p.cosigned)}
          </ActionPanel.Submenu>
        ) : null}
      </ActionPanel.Section>
    </>
  );
}

export function OrganizationActions({ org: o, full = false }: { org: OrganizationDetail; full?: boolean }) {
  const reachable = sectionItems(o, "People").filter((p) => p.href);
  const founders = reachable.filter(isFounder);
  const team = reachable.filter((p) => !isFounder(p));
  const investors = sectionItems(o, "Investors").filter((i) => i.href);
  const person = (p: SectionItem) => (
    <Action.Push
      key={p.key}
      title={p.detail ? `${p.name} — ${p.detail}` : p.name}
      target={<PersonView profileUrl={p.href!} />}
    />
  );
  // read_company takes an id, so an investor linked by any other path opens in the browser.
  const investor = (i: SectionItem) => {
    const id = organizationIdFromPath(i.href);
    return id ? (
      <Action.Push key={i.key} title={i.name} target={<OrganizationView organizationIdentityId={id} />} />
    ) : (
      <Action.OpenInBrowser key={i.key} title={i.name} url={absolute(i.href!)} />
    );
  };

  return (
    <>
      <ActionPanel.Section>
        {!full ? (
          <Action.Push
            title="Show Full Profile"
            icon={Icon.Building}
            target={<OrganizationView organizationIdentityId={o.organizationIdentityId} />}
          />
        ) : null}
        <Action.OpenInBrowser url={o.url} />
        {o.websiteUrl ? <Action.OpenInBrowser title="Open Website" url={o.websiteUrl} /> : null}
        <Action.CopyToClipboard title="Copy Profile URL" content={o.url} />
        <FavoriteAction kind="organizations" id={o.organizationIdentityId} name={o.name} />
      </ActionPanel.Section>
      <ActionPanel.Section title="Explore">
        {founders.length ? (
          <ActionPanel.Submenu title="Founders" icon={Icon.Person}>
            {founders.map(person)}
          </ActionPanel.Submenu>
        ) : null}
        {team.length ? (
          <ActionPanel.Submenu title="People" icon={Icon.TwoPeople}>
            {team.map(person)}
          </ActionPanel.Submenu>
        ) : null}
        <Action.Push
          title="Funding History"
          icon={Icon.BankNote}
          target={<FundingView organizationIdentityId={o.organizationIdentityId} name={o.name} />}
        />
        {investors.length ? (
          <ActionPanel.Submenu title="Investors" icon={Icon.Coins}>
            {investors.map(investor)}
          </ActionPanel.Submenu>
        ) : null}
        <Action.Push title="Open Roles" icon={Icon.PersonLines} target={<JobsView name={o.name} />} />
      </ActionPanel.Section>
    </>
  );
}

function ProfileDetail(props: {
  title: string;
  isLoading: boolean;
  error?: Error;
  retry: () => void;
  content?: Content;
  actions: ReactNode;
}) {
  const { content, error } = props;
  return (
    <Detail
      navigationTitle={props.title}
      isLoading={props.isLoading}
      markdown={content?.markdown ?? (error ? "Couldn’t load this profile." : "")}
      metadata={content ? detailMetadata(content.meta) : undefined}
      actions={
        content ? (
          <ActionPanel>{props.actions}</ActionPanel>
        ) : error ? (
          <ActionPanel>
            <ErrorActions title="Couldn’t load this profile" error={error} retry={props.retry} />
          </ActionPanel>
        ) : undefined
      }
    />
  );
}

export function PersonView(props: PersonReference) {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchPerson, [props], {
    onError: onErrorToast({ title: "Couldn't load profile" }),
  });
  return (
    <ProfileDetail
      title={data ? personName(data) : "Person"}
      isLoading={isLoading}
      error={error}
      retry={revalidate}
      content={data ? personContent(data, { photo: true }) : undefined}
      actions={data ? <PersonActions person={data} full /> : null}
    />
  );
}

export function OrganizationView({ organizationIdentityId }: { organizationIdentityId: string }) {
  const { data, isLoading, error, revalidate } = useCachedPromise(fetchOrganization, [organizationIdentityId], {
    onError: onErrorToast({ title: "Couldn't load profile" }),
  });
  return (
    <ProfileDetail
      title={data?.name ?? "Company"}
      isLoading={isLoading}
      error={error}
      retry={revalidate}
      content={data ? organizationContent(data) : undefined}
      actions={data ? <OrganizationActions org={data} full /> : null}
    />
  );
}
