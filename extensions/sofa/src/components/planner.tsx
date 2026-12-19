import {
  Action,
  ActionPanel,
  Detail,
  Form,
  getPreferenceValues,
  Icon,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { FormValidation, useForm } from "@raycast/utils";
import { useMemo } from "react";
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

interface PlannerValues {
  version: string;
  /** Empty until the user picks one: the plan then uses the build most Macs need */
  build?: string;
  /** Empty until the user picks one: the plan then uses an update where there is one */
  startFrom?: string;
  deferral: string;
  deadline: Date | null;
}

function deferralProblem(input: string | undefined): string | undefined {
  try {
    parseDeferral(input);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** The plan for what the form holds; no plan while a field is invalid, so nothing wrong can be copied. */
function planFor(dataset: Dataset, values: PlannerValues): { plan?: UpdatePlan; planError?: string } {
  try {
    return {
      plan: buildPlan(dataset, {
        version: values.version,
        build: values.build,
        startFrom: values.startFrom as StartFrom | undefined,
        deferralDays: parseDeferral(values.deferral),
        deadline: values.deadline ? localDateTime(values.deadline) : undefined,
      }),
    };
  } catch (error) {
    return { planError: error instanceof Error ? error.message : String(error) };
  }
}

/** The form that plans one macOS update. Pass `navigationTitle` only where it is pushed, not as a command's root. */
export function UpdatePlanner(props: { dataset: Dataset; initialVersion?: string; navigationTitle?: string }) {
  const { dataset } = props;
  const { push } = useNavigation();
  const releases = useMemo(() => plannableReleases(dataset), [dataset]);
  const families = useMemo(() => dataset.families.filter((family) => family.platform === "macos"), [dataset]);

  const { handleSubmit, itemProps, values, setValue } = useForm<PlannerValues>({
    initialValues: {
      version: props.initialVersion ?? releases[0]?.version ?? "",
      deferral: String(preferredDeferral() ?? ""),
      deadline: null,
    },
    validation: {
      version: FormValidation.Required,
      deferral: deferralProblem,
    },
    async onSubmit(submitted) {
      const { plan, planError } = planFor(dataset, submitted);
      if (plan) push(<PlanDetail plan={plan} />);
      else await showToast({ style: Toast.Style.Failure, title: "No plan", message: planError });
    },
  });

  const { version, build, startFrom, deferral, deadline } = values;
  const { plan, planError } = useMemo(
    () => planFor(dataset, { version, build, startFrom, deferral, deadline }),
    [dataset, version, build, startFrom, deferral, deadline],
  );

  return (
    <Form
      navigationTitle={props.navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Show Plan" icon={Icon.Document} onSubmit={handleSubmit} />
          {plan && <PlanCopyActions plan={plan} />}
          <Action.OpenInBrowser title="Open SOFA Update Planner" url={PLANNER_URL} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        {...itemProps.version}
        title="Target Release"
        onChange={(value) => {
          if (value === version) return;
          // Build and starting point belong to a release.
          setValue("version", value);
          setValue("build", undefined);
          setValue("startFrom", undefined);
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
        <Form.Dropdown
          {...itemProps.build}
          title="Build"
          value={plan.build}
          info="Some releases have extra builds for new hardware. Most Macs need the build with the most models."
          onChange={(value) => {
            if (value !== plan.build) setValue("build", value);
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
          {...itemProps.startFrom}
          title="Macs Start On"
          value={plan.startFrom}
          info="An update stays within the major version; an upgrade comes from the one before. They use different product keys."
          onChange={(value) => {
            if (value !== plan.startFrom) setValue("startFrom", value);
          }}
        >
          {plan.available.map((start) => (
            <Form.Dropdown.Item key={start} value={start} title={startLabel(dataset, plan, start)} />
          ))}
        </Form.Dropdown>
      )}

      <Form.TextField
        {...itemProps.deferral}
        title="Deferral (Days)"
        placeholder="None"
        // Shown while typing, not only once the field loses focus.
        error={deferralProblem(deferral)}
        info="How long your DDM settings hold a release back, 1 to 90 days. Empty for none. The default comes from the extension preferences."
      />
      <Form.DatePicker
        {...itemProps.deadline}
        title="Deadline"
        type={Form.DatePicker.Type.DateTime}
        info="Device local time. At the deadline macOS force quits apps and restarts. Needed for the enforcement declaration."
      />

      <Form.Separator />
      <Form.Description title="Plan" text={plan ? summaryText(plan) : (planError ?? "No macOS release in the feed.")} />
      {plan && plan.keys.length > 0 && <Form.Description title="Product Keys" text={keyText(plan.keys)} />}
    </Form>
  );
}
