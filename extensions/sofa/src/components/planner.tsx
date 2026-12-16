import { Action, ActionPanel, Detail, Form, getPreferenceValues, Icon } from "@raycast/api";
import { useMemo, useState } from "react";
import { formatDate } from "../sofa/format";
import { shortName } from "../sofa/normalize";
import {
  buildPlan,
  daysUntil,
  localDateTime,
  parseDeferral,
  planMarkdown,
  plannableReleases,
  StartFrom,
  UpdatePlan,
} from "../sofa/planner";
import { Dataset, ProductKey } from "../sofa/types";

const PLANNER_URL = "https://sofa.macadmins.io/updates/";

/** The deferral from the extension preferences; undefined when it is empty or not 1 to 90. */
export function preferredDeferral(): number | undefined {
  try {
    return parseDeferral(getPreferenceValues<Preferences>().deferralDays);
  } catch {
    return undefined;
  }
}

function inDays(date: string | undefined): string {
  const days = daysUntil(date);
  if (days === undefined) return "";
  if (days > 0) return ` (in ${days} ${days === 1 ? "day" : "days"})`;
  return days === 0 ? " (today)" : ` (${-days} ${days === -1 ? "day" : "days"} ago)`;
}

/** "Installable Until" text; for the newest release Apple moves the date forward daily. */
export function installableText(release: { expirationDate?: string; isLatest: boolean }): string {
  if (!release.expirationDate) return "";
  const date = formatDate(release.expirationDate);
  return release.isLatest ? `${date} or later` : date;
}

function summaryText(plan: UpdatePlan): string {
  const { release } = plan;
  const lines = [
    `${shortName(release)}${plan.build ? ` · build ${plan.build}` : ""}` +
      (release.releaseDate ? ` · released ${formatDate(release.releaseDate)}` : ""),
  ];
  if (plan.visibleOn) {
    lines.push(
      `With a ${plan.deferralDays}-day deferral, devices are offered it on ${formatDate(plan.visibleOn)}${inDays(plan.visibleOn)}.`,
    );
  }
  if (release.expirationDate) lines.push(`Installable until ${installableText(release)}.`);
  lines.push(...plan.warnings.map((warning) => `⚠️ ${warning}`));
  // A form description shows single line breaks; it runs paragraphs separated by a blank line together.
  return lines.join("\n");
}

function keyText(keys: ProductKey[]): string {
  return keys.map((key) => key.key).join("\n");
}

/** Copy actions for the parts of a plan. */
function PlanCopyActions(props: { plan: UpdatePlan }) {
  const { plan } = props;
  return (
    <ActionPanel.Section title="Copy">
      {plan.installTonight && (
        <Action.CopyToClipboard
          title="Copy Install Tonight Command"
          content={plan.installTonight}
          shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
        />
      )}
      {plan.enforcement && (
        <Action.CopyToClipboard
          title="Copy Enforcement Declaration"
          content={plan.enforcement}
          shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
        />
      )}
      <Action.CopyToClipboard
        title="Copy Settings Declaration"
        content={plan.settings}
        shortcut={{ modifiers: ["cmd", "shift"], key: "g" }}
      />
      {plan.keys.length > 0 && (
        <Action.CopyToClipboard
          title="Copy Product Keys"
          content={keyText(plan.keys)}
          shortcut={{ modifiers: ["cmd", "shift"], key: "k" }}
        />
      )}
      <Action.CopyToClipboard
        title="Copy Check Commands"
        content={plan.checkCommands}
        shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
      />
      <Action.CopyToClipboard
        title="Copy Whole Plan as Markdown"
        content={planMarkdown(plan)}
        shortcut={{ modifiers: ["cmd", "shift"], key: "m" }}
      />
    </ActionPanel.Section>
  );
}

function PlanDetail(props: { plan: UpdatePlan }) {
  const { plan } = props;
  const { release } = plan;
  const Metadata = Detail.Metadata;
  return (
    <Detail
      navigationTitle={`Update to ${shortName(release)}`}
      markdown={planMarkdown(plan)}
      metadata={
        <Metadata>
          <Metadata.Label title="Target" text={shortName(release)} />
          {plan.build && <Metadata.Label title="Build" text={plan.build} />}
          {plan.fromMajor && (
            <Metadata.Label
              title="Macs Start On"
              text={`${plan.fromMajor}.x (${plan.startFrom === "upgrade" ? "upgrade" : "update"})`}
            />
          )}
          {release.releaseDate && <Metadata.Label title="Released" text={formatDate(release.releaseDate)} />}
          {plan.visibleOn && (
            <Metadata.Label
              title={`Offered With ${plan.deferralDays}-Day Deferral`}
              text={`${formatDate(plan.visibleOn)}${inDays(plan.visibleOn)}`}
            />
          )}
          {release.expirationDate && <Metadata.Label title="Installable Until" text={installableText(release)} />}
          {release.securityInfo && (
            <Metadata.Link title="Security Notes" text="support.apple.com" target={release.securityInfo} />
          )}
          <Metadata.Separator />
          <Metadata.Link title="How It Works" text="SOFA update planner" target={PLANNER_URL} />
        </Metadata>
      }
      actions={
        <ActionPanel>
          <PlanCopyActions plan={plan} />
          <Action.OpenInBrowser title="Open SOFA Update Planner" url={`${PLANNER_URL}?v=${release.version}`} />
        </ActionPanel>
      }
    />
  );
}

/** Major version the Macs are on for each way to get to the target, from the product keys. */
function startLabel(dataset: Dataset, plan: UpdatePlan, start: StartFrom): string {
  const kind = start === "upgrade" ? "major" : "minor";
  const from = dataset.productKeys.find(
    (key) => key.version === plan.release.version && key.build === plan.build && key.kind === kind,
  )?.fromMajor;
  return `${from ?? "?"}.x – ${start === "upgrade" ? "Upgrade" : "Update"}`;
}

/** The form that plans one macOS update. */
export function UpdatePlanner(props: { dataset: Dataset; initialVersion?: string }) {
  const { dataset } = props;
  const releases = useMemo(() => plannableReleases(dataset), [dataset]);
  const families = useMemo(() => dataset.families.filter((family) => family.platform === "macos"), [dataset]);

  const [version, setVersion] = useState(props.initialVersion ?? releases[0]?.version ?? "");
  const [build, setBuild] = useState<string | undefined>();
  const [startFrom, setStartFrom] = useState<StartFrom | undefined>();
  const [deferral, setDeferral] = useState(() => String(preferredDeferral() ?? ""));
  const [deadline, setDeadline] = useState<Date | null>(null);

  let deferralDays: number | undefined;
  let deferralError: string | undefined;
  try {
    deferralDays = parseDeferral(deferral);
  } catch (error) {
    deferralError = error instanceof Error ? error.message : String(error);
  }

  const { plan, planError } = useMemo(() => {
    try {
      return {
        plan: buildPlan(dataset, {
          version,
          build,
          startFrom,
          deferralDays,
          deadline: deadline ? localDateTime(deadline) : undefined,
        }),
      };
    } catch (error) {
      return { planError: error instanceof Error ? error.message : String(error) };
    }
  }, [dataset, version, build, startFrom, deferralDays, deadline]);

  return (
    <Form
      navigationTitle="Plan macOS Update"
      actions={
        <ActionPanel>
          {plan && <Action.Push title="Show Plan" icon={Icon.Document} target={<PlanDetail plan={plan} />} />}
          {plan && <PlanCopyActions plan={plan} />}
          <Action.OpenInBrowser title="Open SOFA Update Planner" url={PLANNER_URL} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        id="version"
        title="Target Release"
        defaultValue={version}
        onChange={(value) => {
          if (value === version) return;
          // Build and starting point belong to a release.
          setVersion(value);
          setBuild(undefined);
          setStartFrom(undefined);
        }}
      >
        {families.map((family) => (
          <Form.Dropdown.Section key={family.key} title={family.label}>
            {family.releases.map((release) => (
              <Form.Dropdown.Item
                key={release.key}
                value={release.version}
                title={`${release.version}${release.isLatest ? " · latest" : ""}`}
              />
            ))}
          </Form.Dropdown.Section>
        ))}
      </Form.Dropdown>

      {plan && plan.builds.length > 1 && (
        // Remounted per release: a dropdown keeps its own value otherwise.
        <Form.Dropdown
          key={`build-${version}`}
          id="build"
          title="Build"
          defaultValue={plan.build}
          info="Some releases have extra builds for new hardware. Most Macs need the build with the most models."
          onChange={(value) => {
            if (value !== plan.build) setBuild(value);
          }}
        >
          {plan.builds.map((entry) => (
            <Form.Dropdown.Item
              key={entry.build}
              value={entry.build}
              title={`${entry.build}${entry.macs ? ` · ${entry.macs} Mac models` : ""}`}
            />
          ))}
        </Form.Dropdown>
      )}

      {plan && plan.available.length > 1 && (
        <Form.Dropdown
          key={`start-${version}-${plan.build}`}
          id="startFrom"
          title="Macs Start On"
          defaultValue={plan.startFrom}
          info="An update stays within the major version; an upgrade comes from the one before. They use different product keys."
          onChange={(value) => {
            if (value !== plan.startFrom) setStartFrom(value as StartFrom);
          }}
        >
          {plan.available.map((start) => (
            <Form.Dropdown.Item key={start} value={start} title={startLabel(dataset, plan, start)} />
          ))}
        </Form.Dropdown>
      )}

      <Form.TextField
        id="deferral"
        title="Deferral (Days)"
        placeholder="None"
        value={deferral}
        error={deferralError}
        info="How long your DDM settings hold a release back, 1 to 90 days. Empty for none. The default comes from the extension preferences."
        onChange={setDeferral}
      />
      <Form.DatePicker
        id="deadline"
        title="Deadline"
        type={Form.DatePicker.Type.DateTime}
        value={deadline}
        info="Device local time. At the deadline macOS force quits apps and restarts. Needed for the enforcement declaration."
        onChange={setDeadline}
      />

      <Form.Separator />
      <Form.Description title="Plan" text={plan ? summaryText(plan) : (planError ?? "No macOS release in the feed.")} />
      {plan && plan.keys.length > 0 && <Form.Description title="Product Keys" text={keyText(plan.keys)} />}
    </Form>
  );
}
