import {
  Action,
  ActionPanel,
  Alert,
  Color,
  Form,
  Icon,
  List,
  Toast,
  confirmAlert,
  popToRoot,
  showToast,
  useNavigation,
  Keyboard,
} from "@raycast/api";
import { useCachedPromise, withAccessToken } from "@raycast/utils";
import { useState } from "react";
import {
  getCreditBalance,
  getCurrentPlan,
  getMyMemory,
  getToolCreditCosts,
  getUsageSummary,
  getUserInfo,
  listToolCalls,
  rememberAboutMe,
} from "./lib/api";
import { authorize, oauthClient, signOut } from "./lib/auth";
import { APP_ORIGIN } from "./lib/config";
import { ErrorEmptyView, showError } from "./lib/feedback";
import { humanize } from "./lib/markdown";

function RememberForm(props: { onSaved: () => void }) {
  const { pop } = useNavigation();
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  return (
    <Form
      isLoading={saving}
      navigationTitle="Add to ChatAcademia Memory"
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save to Memory"
            icon={Icon.Plus}
            onSubmit={async ({ fact }: { fact: string }) => {
              if (!fact.trim()) return setError("Required");
              if (saving) return;
              setSaving(true);
              const toast = await showToast({ style: Toast.Style.Animated, title: "Saving to memory…" });
              try {
                await rememberAboutMe(fact.trim());
                toast.style = Toast.Style.Success;
                toast.title = "Saved to your ChatAcademia profile";
                props.onSaved();
                pop();
              } catch (failure) {
                await toast.hide();
                await showError(failure, "Could not save");
              } finally {
                setSaving(false);
              }
            }}
          />
        </ActionPanel>
      }
    >
      <Form.Description text="Save one fact about you (role, field, preference) to your ChatAcademia profile. You can review and delete it in the ChatAcademia app." />
      <Form.TextArea
        id="fact"
        title="Fact"
        placeholder="I am a PhD student in developmental psychology"
        error={error}
        onChange={() => setError(undefined)}
      />
    </Form>
  );
}

function Account() {
  const account = useCachedPromise(
    async () => {
      const [user, plan, credits] = await Promise.all([getUserInfo(), getCurrentPlan(), getCreditBalance()]);
      return { user, plan, credits };
    },
    [],
    { keepPreviousData: true },
  );
  const usage = useCachedPromise(() => getUsageSummary(), [], { keepPreviousData: true });
  const calls = useCachedPromise(() => listToolCalls({ pageSize: 20 }), [], { keepPreviousData: true });
  const memory = useCachedPromise(getMyMemory, [], { keepPreviousData: true });
  const costs = useCachedPromise(getToolCreditCosts, [], { keepPreviousData: true, execute: true });

  const reload = () => {
    account.revalidate();
    usage.revalidate();
    calls.revalidate();
    memory.revalidate();
    costs.revalidate();
  };

  const common = (
    <>
      <Action.OpenInBrowser title="Open ChatAcademia" url={APP_ORIGIN} shortcut={Keyboard.Shortcut.Common.Open} />
      <Action.OpenInBrowser title="Manage Account" icon={Icon.Person} url={`${APP_ORIGIN}/account`} />
      <Action.Push
        title="Add to Memory"
        icon={Icon.Plus}
        target={<RememberForm onSaved={memory.revalidate} />}
        shortcut={Keyboard.Shortcut.Common.New}
      />
      <Action title="Reload" icon={Icon.ArrowClockwise} shortcut={Keyboard.Shortcut.Common.Refresh} onAction={reload} />
      <Action
        title="Sign out"
        icon={Icon.Logout}
        style={Action.Style.Destructive}
        onAction={async () => {
          if (
            await confirmAlert({
              title: "Sign out of ChatAcademia?",
              message: "Raycast forgets your ChatAcademia sign-in. You can sign in again any time.",
              primaryAction: { title: "Sign Out", style: Alert.ActionStyle.Destructive },
            })
          ) {
            await signOut();
            await showToast({ style: Toast.Style.Success, title: "Signed out" });
            await popToRoot();
          }
        }}
      />
    </>
  );

  if (account.error && !account.data) {
    return (
      <List>
        <ErrorEmptyView error={account.error} onRetry={reload} />
      </List>
    );
  }

  const data = account.data;
  const planName = data?.plan.plan ? humanize(data.plan.plan.key) : "No plan";
  const status = !data
    ? ""
    : !data.plan.active
      ? "Inactive"
      : data.plan.trialing
        ? "Trial"
        : data.plan.lifetime
          ? "Lifetime"
          : "Active";

  return (
    <List isLoading={account.isLoading || usage.isLoading || calls.isLoading || memory.isLoading || costs.isLoading}>
      {data ? (
        <List.Section title="Account">
          <List.Item
            icon={Icon.Person}
            title={data.user.name || data.user.email}
            subtitle={data.user.email}
            accessories={
              data.user.emailVerified
                ? [{ icon: { source: Icon.CheckCircle, tintColor: Color.Green }, tooltip: "Email verified" }]
                : [{ tag: { value: "Email not verified", color: Color.Orange } }]
            }
            actions={<ActionPanel>{common}</ActionPanel>}
          />
          <List.Item
            icon={Icon.Star}
            title="Plan"
            subtitle={planName}
            accessories={[{ tag: { value: status, color: data.plan.active ? Color.Green : Color.Orange } }]}
            actions={<ActionPanel>{common}</ActionPanel>}
          />
          <List.Item
            icon={Icon.Coins}
            title="Credits Available"
            subtitle={`${data.credits.availableCredits.toLocaleString("en-US")} of ${data.credits.allocatedCredits.toLocaleString("en-US")}`}
            accessories={[{ text: `${data.credits.usedCredits.toLocaleString("en-US")} used` }]}
            actions={<ActionPanel>{common}</ActionPanel>}
          />
        </List.Section>
      ) : null}
      {usage.data ? (
        <List.Section
          title="Last 30 Days"
          subtitle={`${usage.data.totalCalls} calls · ${usage.data.chargedCredits} credits`}
        >
          {usage.data.tools
            .filter((tool) => tool.totalCalls > 0)
            .sort((a, b) => b.totalCalls - a.totalCalls)
            .map((tool) => (
              <List.Item
                key={tool.tool}
                icon={Icon.BarChart}
                title={humanize(tool.tool)}
                accessories={[{ text: `${tool.totalCalls} calls` }, { text: `${tool.chargedCredits} credits` }]}
                actions={<ActionPanel>{common}</ActionPanel>}
              />
            ))}
        </List.Section>
      ) : null}
      {calls.data ? (
        <List.Section title="Recent Requests">
          {calls.data.calls.map((call, index) => (
            <List.Item
              key={`${call.createdAt}-${index}`}
              icon={
                call.status === "succeeded"
                  ? { source: Icon.CheckCircle, tintColor: Color.Green }
                  : call.status === "failed"
                    ? { source: Icon.XMarkCircle, tintColor: Color.Red }
                    : { source: Icon.Clock, tintColor: Color.SecondaryText }
              }
              title={humanize(call.tool)}
              accessories={[{ text: `${call.credits} credits` }, { date: new Date(call.createdAt) }]}
              actions={<ActionPanel>{common}</ActionPanel>}
            />
          ))}
        </List.Section>
      ) : null}
      {memory.data ? (
        <List.Section title="Memory">
          <List.Item
            icon={Icon.Bookmark}
            title="Profile"
            subtitle={memory.data.profile ? "Saved" : "Empty"}
            accessories={[{ text: memory.data.learnFromChats ? "Learns from chats" : "Learning off" }]}
            actions={
              <ActionPanel>
                {memory.data.profile ? (
                  <Action.CopyToClipboard title="Copy Profile" content={memory.data.profile} />
                ) : null}
                {common}
              </ActionPanel>
            }
          />
          {memory.data.activeResearch ? (
            <List.Item
              icon={Icon.Book}
              title="Active Research"
              subtitle="Saved"
              actions={
                <ActionPanel>
                  <Action.CopyToClipboard title="Copy Active Research" content={memory.data.activeResearch} />
                  {common}
                </ActionPanel>
              }
            />
          ) : null}
        </List.Section>
      ) : null}
      {costs.data ? (
        <List.Section title="Credits per Tool">
          {costs.data.tools
            .filter((tool) => tool.baseCreditsPerUnit > 0)
            .map((tool) => (
              <List.Item
                key={tool.name}
                icon={Icon.Coin}
                title={humanize(tool.name)}
                accessories={[
                  {
                    text: `${tool.baseCreditsPerUnit} per ${tool.unit}${tool.additionalModelCredits ? " + model usage" : ""}`,
                  },
                ]}
                actions={<ActionPanel>{common}</ActionPanel>}
              />
            ))}
        </List.Section>
      ) : null}
    </List>
  );
}

export default withAccessToken({ authorize, client: oauthClient })(Account);
