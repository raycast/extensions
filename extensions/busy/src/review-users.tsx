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

type Group = "toReview" | "kept" | "hidden" | "gone";

function groupOf(u: OfficeUser): Group {
  if (u.lifecycle !== "active") return "gone";
  if (u.hidden) return "hidden";
  return u.reviewed ? "kept" : "toReview";
}

const GROUPS: { group: Group; title: string }[] = [
  { group: "toReview", title: "To Review" },
  { group: "kept", title: "Kept" },
  { group: "hidden", title: "Hidden by You" },
  { group: "gone", title: "Inactive or Left in Busy" },
];

const ICONS: Record<Group, List.Item.Props["icon"]> = {
  toReview: Icon.Circle,
  kept: { source: Icon.CheckCircle, tintColor: Color.Green },
  hidden: { source: Icon.EyeDisabled, tintColor: Color.SecondaryText },
  gone: { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
};

/** Every user in the office, grouped by your decision, so you can go back and change one. */
function OfficeReview({ office, officeId }: { office: string; officeId: string }) {
  const { data, isLoading, error, mutate, revalidate } = usePromise(loadDatabase);
  const users = Object.values(data?.offices[office] ?? {}).sort(
    (a, b) => a.name.localeCompare(b.name, "nb") || a.id.localeCompare(b.id),
  );
  const toReview = users.filter(inQueue);

  async function update(targets: OfficeUser[], change: (row: OfficeUser) => void, message: string) {
    const saved = updateDatabase((d) => {
      for (const { id } of targets) {
        const row = d.offices[office]?.[id];
        if (row) change(row);
      }
    });
    await mutate(saved, { shouldRevalidateAfter: false });
    await showToast({ style: Toast.Style.Success, title: message });
  }

  return (
    <List
      isLoading={isLoading}
      navigationTitle={`Review ${office}`}
      searchBarPlaceholder={
        toReview.length ? `${toReview.length} of ${users.length} users left to review` : `All users in ${office}`
      }
    >
      {error ? (
        <LoadError error={error} retry={revalidate} />
      ) : (
        <List.EmptyView icon={Icon.TwoPeople} title={`No users in ${office}`} />
      )}
      {GROUPS.map(({ group, title }) => {
        const rows = users.filter((u) => groupOf(u) === group);
        return (
          <List.Section key={group} title={title} subtitle={String(rows.length)}>
            {rows.map((user) => {
              const membership: Membership = { office, officeId, userId: user.id, name: user.name, user };
              const reviewed = user.reviewed === true;
              return (
                <List.Item
                  key={user.id}
                  title={user.name}
                  subtitle={`ID ${user.id}`}
                  icon={ICONS[group]}
                  keywords={[user.id]}
                  accessories={group === "gone" ? [{ tag: user.lifecycle }] : []}
                  actions={
                    <ActionPanel>
                      <Action
                        title={reviewed ? "Mark as Not Reviewed" : "Keep"}
                        icon={reviewed ? Icon.Circle : Icon.Check}
                        onAction={() =>
                          update(
                            [user],
                            (row) => {
                              row.reviewed = !reviewed;
                            },
                            reviewed ? `${user.name} is back in the review` : `Kept ${user.name}`,
                          )
                        }
                      />
                      {user.hidden ? (
                        <Action
                          title="Show in Search"
                          icon={Icon.Eye}
                          shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                          onAction={() =>
                            update(
                              [user],
                              (row) => {
                                row.hidden = false;
                                row.reviewed = true;
                              },
                              `${user.name} shows in the search again`,
                            )
                          }
                        />
                      ) : (
                        <Action
                          title="Hide from List"
                          icon={Icon.EyeDisabled}
                          style={Action.Style.Destructive}
                          shortcut={{ modifiers: ["cmd"], key: "backspace" }}
                          onAction={() =>
                            update(
                              [user],
                              (row) => {
                                row.hidden = true;
                              },
                              `Hid ${user.name} (Busy is unchanged)`,
                            )
                          }
                        />
                      )}
                      <Action
                        title="Open in Busy"
                        icon={Icon.Calendar}
                        shortcut={Keyboard.Shortcut.Common.Open}
                        onAction={() => openMembership(membership)}
                      />
                      <Action.OpenInBrowser title="Open Without Switching" url={timelineUrl(officeId, user.id)} />
                      {toReview.length > 0 && (
                        <Action
                          title="Keep All to Review"
                          icon={Icon.CheckCircle}
                          shortcut={{ modifiers: ["cmd", "shift"], key: "enter" }}
                          onAction={async () => {
                            if (
                              await confirmAlert({
                                title: `Keep all ${toReview.length} users left to review in ${office}?`,
                              })
                            ) {
                              await update(
                                toReview,
                                (row) => {
                                  row.reviewed = true;
                                },
                                `Kept ${toReview.length} users`,
                              );
                            }
                          }}
                        />
                      )}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
