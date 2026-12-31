import { startOfToday } from "date-fns";
import { useState } from "react";

import { Action, ActionPanel, Color, Icon, Keyboard, List, openExtensionPreferences } from "@raycast/api";

import { ResponseError } from "@/api/request";
import { ActionsCost, ReloadAfter } from "@/components/costs/ActionsCost";
import { useCosts } from "@/hooks/useCosts";
import { CostObject } from "@/types/cost";
import { openCommand } from "@/utils/commands";
import {
  CostFilter,
  costFilterOptions,
  costFilters,
  costLabel,
  costStatus,
  matchesCost,
  statusLabel,
} from "@/utils/costs";
import { formatPrice } from "@/utils/formatters";

const API_SETTINGS_URL = "https://app.infakt.pl/app/ustawienia/inne_opcje/api";

export function SearchCosts() {
  const [searchText, setSearchText] = useState("");
  const [filter, setFilter] = useState<CostFilter>("all");

  const { costsIsLoading, costsData, costsPagination, costsMutate, costsError } = useCosts({
    filters: costFilters(filter, startOfToday()),
    loadAll: searchText !== "",
  });

  return (
    <List
      isLoading={costsIsLoading}
      pagination={costsPagination}
      onSearchTextChange={setSearchText}
      throttle
      searchBarPlaceholder="Search costs by seller, tax number, document number or description..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter Costs" storeValue={true} onChange={(value) => setFilter(value as CostFilter)}>
          {costFilterOptions.map((option) => (
            <List.Dropdown.Item key={option.value} {...option} />
          ))}
        </List.Dropdown>
      }
    >
      {costsError ? (
        <CostsError error={costsError} />
      ) : (
        <List.EmptyView
          title="No Costs"
          icon={Icon.Receipt}
          actions={
            <ActionPanel>
              <Action
                title="Upload Cost"
                icon={Icon.Upload}
                shortcut={Keyboard.Shortcut.Common.New}
                onAction={() => openCommand("upload_cost")}
              />
            </ActionPanel>
          }
        />
      )}

      {/* After an error costsData still has the costs loaded before, which would hide the error. */}
      {(costsError ? [] : costsData)
        .filter((cost) => matchesCost(cost, searchText))
        .map((cost) => (
          <CostListItem key={cost.uuid} cost={cost} reloadAfter={costsMutate} />
        ))}
    </List>
  );
}

function CostsError({ error }: { error: Error }) {
  const needsNewKey = error instanceof ResponseError && error.missingPermission;

  return (
    <List.EmptyView
      title={needsNewKey ? "No Access to Costs" : "Couldn't Load Costs"}
      description={error.message}
      icon={{ source: needsNewKey ? Icon.Key : Icon.ExclamationMark, tintColor: Color.Red }}
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open API Settings in InFakt" url={API_SETTINGS_URL} />
          <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
        </ActionPanel>
      }
    />
  );
}

const PAYMENT_ICONS: Record<string, { source: Icon; tintColor: Color }> = {
  paid: { source: Icon.CheckCircle, tintColor: Color.Green },
  unpaid: { source: Icon.Circle, tintColor: Color.Orange },
  partial_payment: { source: Icon.CircleProgress50, tintColor: Color.Orange },
};

type CostListItemProps = {
  cost: CostObject;
  reloadAfter: ReloadAfter;
};

function CostListItem({ cost, reloadAfter }: CostListItemProps) {
  const label = costLabel(cost);
  const payment = costStatus(cost, "payment");
  const accounting = costStatus(cost, "cost_accounting");
  const needsAttention = accounting?.symbol === "to_clarify" || accounting?.symbol === "cost_rejected";
  const isAccounted = accounting?.symbol === "cost_accounted" || accounting?.symbol === "autox_accounted";

  return (
    <List.Item
      title={label}
      subtitle={cost.number && cost.number !== label ? cost.number : undefined}
      icon={{
        value: PAYMENT_ICONS[payment?.symbol ?? ""] ?? { source: Icon.MinusCircle, tintColor: Color.SecondaryText },
        tooltip: payment ? `Payment: ${statusLabel(payment)}` : "",
      }}
      accessories={[
        ...(accounting && !isAccounted
          ? [
              {
                tag: { value: statusLabel(accounting), color: needsAttention ? Color.Red : Color.SecondaryText },
                tooltip: "Accounting",
              },
            ]
          : []),
        ...(cost.issue_date ? [{ text: cost.issue_date, icon: Icon.Calendar, tooltip: "Issue Date" }] : []),
        ...(typeof cost.gross_price === "number"
          ? [{ text: formatPrice(cost.gross_price, cost.currency), tooltip: "Gross Price" }]
          : []),
      ]}
      actions={<ActionsCost cost={cost} reloadAfter={reloadAfter} showsDetails />}
    />
  );
}
