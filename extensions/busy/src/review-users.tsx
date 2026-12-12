import { Action, ActionPanel, Color, Icon, List, Toast, confirmAlert, showToast, Keyboard } from "@raycast/api";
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
  const { data: db, isLoading, revalidate } = usePromise(loadDatabase);
  const offices = getOffices().filter((o) => db?.offices[o.name]);

  return (
    <List isLoading={isLoading} searchBarPlaceholder="Pick an office to review…">
      <List.EmptyView icon={Icon.TwoPeople} title="No users yet" description="Run Refresh Busy Data first." />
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

function OfficeReview({ office, officeId }: { office: string; officeId: string }) {
  const { data, isLoading, mutate } = usePromise(loadDatabase);
  const rows = Object.entries(data?.offices[office] ?? {})
    .filter(([, u]) => inQueue(u))
    .sort(([a], [b]) => a.localeCompare(b, "nb"));

  async function decide(names: string[], keep: boolean) {
    const update = updateDatabase((d) => {
      for (const name of names) {
        const row = d.offices[office]?.[name];
        if (!row) continue;
        if (keep) row.reviewed = true;
        else row.hidden = true;
      }
    });
    await mutate(update, { shouldRevalidateAfter: false });
    await showToast({
      style: Toast.Style.Success,
      title:
        names.length === 1 ? `${keep ? "Kept" : "Hid"} ${names[0]}` : `${keep ? "Kept" : "Hid"} ${names.length} users`,
    });
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Review ${office}`}
      searchBarPlaceholder={`${rows.length} users left in ${office}`}
    >
      {data && (
        <List.EmptyView icon={{ source: Icon.CheckCircle, tintColor: Color.Green }} title={`${office} is reviewed`} />
      )}
      {rows.map(([name, user]) => {
        const membership: Membership = { office, officeId, userId: user.id, name, user };
        return (
          <List.Item
            key={name}
            title={name}
            subtitle={`ID ${user.id}`}
            icon={Icon.Person}
            actions={
              <ActionPanel>
                <Action title="Keep" icon={Icon.Check} onAction={() => decide([name], true)} />
                <Action
                  title="Hide from List"
                  icon={Icon.EyeDisabled}
                  style={Action.Style.Destructive}
                  shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                  onAction={() => decide([name], false)}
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
                      await decide(
                        rows.map(([n]) => n),
                        true,
                      );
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
