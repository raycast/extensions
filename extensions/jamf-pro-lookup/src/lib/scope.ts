/** Read-only rendering of a Classic policy/profile scope. No secrets here. */
import type { PolicyScope, ClassicNamedRef } from "./types";
import { escapeInline } from "./format";

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

/** One-line scope summary for a metadata label. */
export function scopeSummary(scope?: PolicyScope): string {
  if (!scope) return "—";
  if (scope.all_computers && scope.all_jss_users) return "All Computers · All Users";
  if (scope.all_computers) return "All Computers";
  if (scope.all_jss_users) return "All Users";
  const counts: Array<[number, string]> = [
    [scope.computer_groups?.length ?? 0, "group"],
    [scope.computers?.length ?? 0, "computer"],
    [scope.buildings?.length ?? 0, "building"],
    [scope.departments?.length ?? 0, "department"],
    [scope.jss_user_groups?.length ?? 0, "user group"],
    [scope.jss_users?.length ?? 0, "user"],
  ];
  const parts = counts.filter(([n]) => n > 0).map(([n, word]) => plural(n, word));
  return parts.length ? parts.join(" · ") : "No targets";
}

function nameList(title: string, items?: ClassicNamedRef[]): string {
  const named = (items ?? []).filter((i) => i.name);
  if (!named.length) return "";
  return `**${title}**\n${named.map((i) => `- ${escapeInline(i.name ?? "")}`).join("\n")}`;
}

/** Multi-line markdown detailing targets and exclusions. */
export function scopeMarkdown(scope?: PolicyScope): string {
  if (!scope) return "";
  const parts: string[] = ["## Scope"];
  if (scope.all_computers || scope.all_jss_users) {
    const all = [
      scope.all_computers && "**all computers**",
      scope.all_jss_users && "**all users**",
    ];
    parts.push(`Targeted at ${all.filter(Boolean).join(" and ")}.`);
  } else {
    const targets = [
      nameList("Computer Groups", scope.computer_groups),
      nameList("Computers", scope.computers),
      nameList("Buildings", scope.buildings),
      nameList("Departments", scope.departments),
      nameList("User Groups", scope.jss_user_groups),
      nameList("Users", scope.jss_users),
    ].filter(Boolean);
    parts.push(targets.length ? targets.join("\n\n") : "_No targets._");
  }
  const exclusions = [
    nameList("Excluded Groups", scope.exclusions?.computer_groups),
    nameList("Excluded Computers", scope.exclusions?.computers),
    nameList("Excluded Buildings", scope.exclusions?.buildings),
    nameList("Excluded Departments", scope.exclusions?.departments),
    nameList("Excluded User Groups", scope.exclusions?.jss_user_groups),
    nameList("Excluded Users", scope.exclusions?.jss_users),
  ].filter(Boolean);
  if (exclusions.length) parts.push(`### Exclusions\n\n${exclusions.join("\n\n")}`);
  return parts.join("\n\n");
}
