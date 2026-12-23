import { sections, panelGroups, panelKey, panelTitles } from "./directory.mjs";
import { settings, useFavourites } from "./Favourites";
import { adultRows } from "./adult.mjs";
function resultIcon(flag) {
  if (flag?.startsWith("Critical ")) return Icon.Warning;
  if (flag === "Indeterminate" || flag === "Possible critical")
    return { source: Icon.Heartbeat, tintColor: Color.SecondaryText };
  return { source: Icon.Heartbeat, tintColor: labColor(flag, true) };
}
function labColor(flag, warning) {
  if (flag?.startsWith("Critical ")) return Color.Red;
  if (["Within range", "Below limit"].includes(flag)) return Color.Green;
  if (["Indeterminate", "Reference only"].includes(flag))
    return Color.SecondaryText;
  return warning ? Color.Orange : Color.SecondaryText;
}
import { lookupLab } from "./lookup.mjs";
import { limits } from "./critical.mjs";
import { gestational } from "./specialties.mjs";
import { specialist } from "./bands.mjs";
import { references, contextNotes } from "./references.mjs";
import { Note } from "./Native";
import React, { useState } from "react";
import {
  List,
  ActionPanel,
  Action,
  Color,
  Icon,
  getPreferenceValues,
} from "@raycast/api";
import { labs, search, rows } from "./data.mjs";
import { children, pregnancy } from "./extended.mjs";
import { profile } from "./chem.mjs";
const icon = () => ({ source: Icon.Heartbeat, tintColor: Color.Green });
const tag = (value, color) => ({ tag: { value, color } });
import WidgetEditor from "./WidgetEditor";
export default function LabResults(props) {
  if (props.launchContext?.editWidget === true)
    return <WidgetEditor initial={props.launchContext.tests || ""} />;
  return <LabSearch {...props} />;
}

function LabSearch({ launchContext, arguments: args }) {
  const prefs = getPreferenceValues();
  const initial = typeof args?.query === "string" ? args.query.trim() : "";
  const [text, set] = useState(initial || launchContext?.test || "");

  const { favourites, extras, jump } = useFavourites("lab", set);
  const q = text.toLowerCase().trim().replace(/\s+/g, " ");
  const panel = panelKey(q);
  const menu = q === "panels" || q === "panel";
  const lookup = panel || menu ? null : lookupLab(text, prefs.labPolicy);
  const context = !lookup ? specialist(q) : null;
  const { group, id: specialId, rows: specialRows, message } = context || {};
  const result = !lookup && !menu ? search(q) : { items: [] };
  const noAdult = !!context;
  const matched = !noAdult ? result.items : [];
  const notes = references.filter(
    ([section, name, , , aliases]) =>
      !lookup &&
      !panel &&
      !menu &&
      !noAdult &&
      (!q ||
        name.toLowerCase().includes(q) ||
        aliases.includes(q) ||
        (section === "lab" &&
          aliases
            .split(" ")
            .some((k) => k.length > 1 && q.startsWith(k + " "))) ||
        q.startsWith(name.toLowerCase() + " ")),
  );
  const groups = panel
    ? [{ title: panelTitles.get(panel), items: matched, notes: [] }]
    : sections(matched, notes);
  const direct = [
    ["child", "Paediatric References", Object.keys(children).length + " tests"],
    [
      "pregnancy",
      "Pregnancy References",
      Object.keys(pregnancy).length + gestational.length + " tests",
    ],
    [
      "qualitative",
      "Qualitative Tests",
      "Positive, negative and indeterminate",
    ],
    ["critical", "Critical Reporting Limits", "Laboratory-specific policies"],
  ];
  function link(key, title, subtitle, count) {
    return (
      <List.Item
        key={key}
        title={title}
        subtitle={subtitle}
        accessories={count ? [{ text: count + " tests" }] : []}
        actions={
          <ActionPanel>
            <Action title="Browse Panel" onAction={() => set(key)} />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List
      filtering={false}
      navigationTitle="Lab Results"
      searchText={text}
      onSearchTextChange={set}
      searchBarPlaceholder="Try hb=100 mcv=80, na 140, fbc or ana positive"
    >
      <List.EmptyView
        title="No matching reference"
        description="Check the name, units and input order."
        actions={<ActionPanel>{settings}</ActionPanel>}
      />
      {lookup && (
        <List.Section
          title={lookup.heading}
          subtitle="Return for details"
        >
          {lookup.cards.map((x, i) => {
            const content = [x.title, x.flag, x.detail, x.source]
              .filter(Boolean)
              .join(" · ");
            return (
              <List.Item
                key={String(i) + x.title}
                title={x.title}
                subtitle={x.population ?? x.detail}
                icon={
                  x.population
                    ? resultIcon(x.flag)
                    : x.warning
                      ? Icon.Warning
                      : icon()
                }
                accessories={[
                  ...(x.range ? [{ text: x.range }] : []),
                  ...(x.flag ? [tag(x.flag, labColor(x.flag, x.warning))] : []),
                ]}
                actions={
                  <ActionPanel>
                    {x.query ? (
                      <Action
                        title="Read Interpretations"
                        onAction={() => set(x.query)}
                      />
                    ) : (
                      <ActionPanel.Section>
                        <Action.Push
                          title="Inspect Reference"
                          target={
                            <Note
                              title={x.title}
                              body={[x.flag, x.detail]
                                .filter(Boolean)
                                .join("\n\n")}
                              source={x.source}
                            />
                          }
                        />
                        <Action.CopyToClipboard
                          title="Copy This Result"
                          content={content}
                        />
                      </ActionPanel.Section>
                    )}
                    {lookup.heading.startsWith("Multiple results") && (
                      <Action.CopyToClipboard
                        title="Copy All Results"
                        content={lookup.cards
                          .map((c) =>
                            [c.title, c.detail, c.flag, c.source]
                              .filter(Boolean)
                              .join(" · "),
                          )
                          .join("\n")}
                      />
                    )}
                    {settings}
                  </ActionPanel>
                }
              />
            );
          })}
        </List.Section>
      )}
      {!q && favourites.length > 0 && (
        <List.Section title="Favourites">
          {favourites.map((p) => jump(p.k, p.id, p.title))}
        </List.Section>
      )}
      {!q && (
        <List.Section title="Laboratory directory">
          {link(
            "panels",
            "Browse Lab Panels",
            "Blood tests, other specimens and specialist references",
          )}
        </List.Section>
      )}
      {menu &&
        panelGroups.map(([title, entries]) => (
          <List.Section key={title} title={title}>
            {entries.map(([id, name, abbr]) =>
              link(id, name, abbr, search(id).items.length),
            )}
          </List.Section>
        ))}
      {menu && (
        <List.Section title="Specialist References">
          {direct.map(([id, name, info]) => link(id, name, info))}
        </List.Section>
      )}
      {context?.browse &&
        sections(context.browse, [], (x) => x.lab.id).map(
          ({ title, items }) => (
            <List.Section
              key={title}
              title={title}
              subtitle={
                context.omitted
                  ? context.omitted + " tests without tables"
                  : "Select a test"
              }
            >
              {items.map(({ lab, query }) => link(query, lab.name, lab.id))}
            </List.Section>
          ),
        )}
      {noAdult && !context?.browse && (
        <List.Section
          title={group?.source || "Specialist ranges"}
          subtitle={message}
        >
          {specialRows ? (
            specialRows.map(([label, r]) => (
              <List.Item
                key={label}
                title={label}
                subtitle={
                  specialRows.length === 1
                    ? specialId + " · " + message
                    : specialId
                }
                accessories={[
                  { text: r + " " + (/\d/.test(r) ? group.unit : "") },
                ]}
                actions={
                  <ActionPanel>
                    <Action.Push
                      title="Inspect Reference"
                      target={
                        <Note
                          title={specialId + " · " + label}
                          body={
                            r +
                            " " +
                            (/\d/.test(r) ? group.unit : "") +
                            " · " +
                            message
                          }
                          source={group.source}
                        />
                      }
                    />
                    {extras()}
                  </ActionPanel>
                }
              />
            ))
          ) : (
            <List.Item
              title="No matching specialist range"
              subtitle={message || "Adult comparison withheld"}
            />
          )}
        </List.Section>
      )}
      {!noAdult && result.error && (
        <List.Item
          title="Check lab input"
          subtitle={result.error}
          icon={Icon.Warning}
        />
      )}
      {groups.map(({ title, items, notes: groupNotes }) => (
        <List.Section
          key={title}
          title={title}
          subtitle={
            items.some((l) => l.guide)
              ? "Adult guide · Check source"
              : "Return for details"
          }
        >
          {items.flatMap((item) => {
            const l = profile(item, "glos");
            return adultRows(l, result, prefs.labPolicy).map((row) => {
              const value =
                result.value === undefined
                  ? ""
                  : (result.op || "") + result.value + " " + l.unit;
              const summary = [
                l.name,
                row.label,
                value,
                row.status,
                row.range,
                row.notification?.detail,
                l.source,
              ]
                .filter(Boolean)
                .join(" · ");
              return (
                <List.Item
                  key={l.id + row.label}
                  title={value ? l.id + "  " + value : l.name}
                  icon={row.status ? resultIcon(row.status) : icon()}
                  subtitle={
                    (value
                      ? [
                          "CO2",
                          "HCO3",
                          "UCl",
                          "UK",
                          "UNa",
                          "UCa",
                          "UMg",
                          "UPO4",
                          "UUrate",
                          "UUrea",
                          "Lac",
                          "CrCl",
                        ].includes(l.id)
                        ? l.name + " · "
                        : ""
                      : l.id + " · ") +
                    row.label +
                    (value && l.id === "Cr" ? " · Enzymatic" : "")
                  }
                  accessories={[
                    { text: row.range },
                    ...(row.status
                      ? [tag(row.status, labColor(row.status, true))]
                      : []),
                  ]}
                  actions={
                    <ActionPanel>
                      <Action.Push
                        title="Inspect Lab Reference"
                        target={
                          <Note
                            title={l.name}
                            body={
                              summary +
                              (l.guide
                                ? "\n\nHealthy adult comparison only. Individual treatment targets depend on clinical context."
                                : "") +
                              "\n\nAdult comparison only. For serum markers a range cannot confirm or exclude disease. Check specimen, collection time and method." +
                              (profile(l, "tees") !== l
                                ? "\n\nSouth Tees NHS reference for comparison\n" +
                                  rows(profile(l, "tees"))
                                    .map((r) => r.label + " · " + r.range)
                                    .join("\n\n")
                                : "")
                            }
                            source={l.source}
                          />
                        }
                      />
                      <Action.CopyToClipboard
                        title="Copy Reference"
                        shortcut={{ modifiers: ["cmd"], key: "c" }}
                        content={summary}
                      />
                      {limits.some((t) => t.id === l.id) && (
                        <Action
                          title="View Local Reporting Limits"
                          onAction={() =>
                            set(
                              "critical " +
                                l.id +
                                (result.value === undefined
                                  ? ""
                                  : " " +
                                    (result.op || "") +
                                    result.value +
                                    " " +
                                    l.unit),
                            )
                          }
                        />
                      )}
                      {children[l.id] && (
                        <Action
                          title="Show Paediatric Ranges"
                          onAction={() => set(l.id + " child")}
                        />
                      )}
                      {pregnancy[l.id] && (
                        <Action
                          title="Show Pregnancy References"
                          onAction={() => set(l.id + " pregnancy")}
                        />
                      )}
                      {extras("lab", l.id, l.name)}
                    </ActionPanel>
                  }
                />
              );
            });
          })}
          {groupNotes.map(([k, name, descr, url]) => (
            <List.Item
              key={name}
              title={name}
              subtitle={descr}
              icon={icon()}
              actions={
                <ActionPanel>
                  <Action.Push
                    title="Read Reference"
                    target={
                      <Note
                        title={name}
                        source={new URL(url).hostname}
                        body={contextNotes[name]}
                      />
                    }
                  />
                  {extras(k, name, name)}
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {!q && (
        <List.Section title="Specialist References">
          {direct.map(([id, name, info]) => link(id, name, info))}
        </List.Section>
      )}
    </List>
  );
}
