import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  confirmAlert,
  showToast,
  Keyboard,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { markUsed, openMembership } from "./lib/busy";
import { timelineUrl } from "./lib/config";
import { getOffices } from "./lib/offices";
import { Membership, OfficeUser, loadDatabase, updateDatabase } from "./lib/store";

/** Active in Busy, not hidden and not yet kept by you. */
const inQueue = (u: OfficeUser) => u.lifecycle === "active" && !u.hidden && !u.reviewed;

export default function ReviewUsers() {
  useEffect(markUsed, []);
  const { data: db, isLoading, error, revalidate } = usePromise(loadDatabase);
  const offices = getOffices().filter((o) => db?.offices[o.name]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Pick an office to review…">
      {error ? (
        <LoadError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.TwoPeople} title="No users yet" description="Run Refresh Busy Data first." />
      )}
      {offices.map((office) => {
        const users = db!.offices[office.name];
        const queue = Object.values(users).filter(inQueue).length;
        return (
          <List.Item
            key={office.id}
            title={office.name}
            icon={Icon.Building}
            subtitle={`${Object.keys(users).length} users`}
            accessories={[
              queue
                ? { tag: { value: `${queue} to review`, color: Color.Orange } }
                : { tag: { value: "Done", color: Color.Green } },
            ]}
            actions={
              <ActionPanel>
                <Action.Push
                  title="Review Users"
                  icon={Icon.CheckList}
                  target={<OfficeReview office={office.name} officeId={office.id} />}
                  onPop={revalidate}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

function LoadError({ error, retry }: { error: Error; retry: () => void }) {
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Red }}
      title="Could not load users"
      description={error.message}
      actions={
        <ActionPanel>
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

function OfficeReview({ office, officeId }: { office: string; officeId: string }) {
  const { data, isLoading, error, mutate, revalidate } = usePromise(loadDatabase);
  const rows = Object.values(data?.offices[office] ?? {})
    .filter(inQueue)
    .sort((a, b) => a.name.localeCompare(b.name, "nb") || a.id.localeCompare(b.id));

  async function decide(users: OfficeUser[], keep: boolean) {
    const update = updateDatabase((d) => {
      for (const { id } of users) {
        const row = d.offices[office]?.[id];
        if (!row) continue;
        if (keep) row.reviewed = true;
        else row.hidden = true;
      }
    });
    await mutate(update, { shouldRevalidateAfter: false });
    await showToast({
      style: Toast.Style.Success,
      title:
        users.length === 1
          ? `${keep ? "Kept" : "Hid"} ${users[0].name}`
          : `${keep ? "Kept" : "Hid"} ${users.length} users`,
    });
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Review ${office}`}
      searchBarPlaceholder={`${rows.length} users left in ${office}`}
    >
      {error ? (
        <LoadError error={error} retry={revalidate} />
      ) : (
        data && (
          <List.EmptyView icon={{ source: Icon.CheckCircle, tintColor: Color.Green }} title={`${office} is reviewed`} />
        )
      )}
      {rows.map((user) => {
        const membership: Membership = { office, officeId, userId: user.id, name: user.name, user };
        return (
          <List.Item
            key={user.id}
            title={user.name}
            subtitle={`ID ${user.id}`}
            icon={Icon.Person}
            actions={
              <ActionPanel>
                <Action title="Keep" icon={Icon.Check} onAction={() => decide([user], true)} />
                <Action
                  title="Hide from List"
                  icon={Icon.EyeDisabled}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                  onAction={() => decide([user], false)}
                />
                <Action
                  title="Open in Busy"
                  icon={Icon.Calendar}
                  shortcut={Keyboard.Shortcut.Common.Open}
                  onAction={() => openMembership(membership)}
                />
                <Action.OpenInBrowser title="Open Without Switching" url={timelineUrl(officeId, user.id)} />
                <Action
                  title="Keep All Remaining"
                  icon={Icon.CheckCircle}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "enter" }}
                  onAction={async () => {
                    if (await confirmAlert({ title: `Keep all ${rows.length} remaining users in ${office}?` })) {
                      await decide(rows, true);
                    }
                  }}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
