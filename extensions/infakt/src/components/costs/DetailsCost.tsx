import { Color, Detail, Icon } from "@raycast/api";

import { ActionsCost, ReloadAfter } from "@/components/costs/ActionsCost";
import { useCost } from "@/hooks/useCost";
import { CostObject } from "@/types/cost";
import { categoryLabel } from "@/utils/costCategories";
import { costMarkdown, costStatus, statusLabel } from "@/utils/costs";
import { formatPrice } from "@/utils/formatters";

type Props = {
  uuid: CostObject["uuid"];
  /** What the list already knows, shown until the rest loads. */
  cost?: CostObject;
  /** Reloads the list this view was opened from. */
  reloadAfter?: ReloadAfter;
  /** Leaves the view, as there is nothing more to show. */
  afterDelete: () => void;
  /** Only for a view pushed from another one. At the root Raycast shows the title of the command. */
  navigationTitle?: string;
};

export function DetailsCost({ uuid, cost: listedCost, reloadAfter, afterDelete, navigationTitle }: Props) {
  const { costData, costIsLoading, costError, reloadCost } = useCost(uuid);
  const cost = costData ?? listedCost;

  if (!cost) {
    const problem = costError ? `# Couldn't Load the Cost\n\n${costError.message}` : "";
    return <Detail isLoading={costIsLoading} markdown={problem} />;
  }

  const reloadBothAfter: ReloadAfter = async (request) => {
    try {
      return await (reloadAfter ? reloadAfter(request) : request);
    } finally {
      reloadCost();
    }
  };

  const payment = costStatus(cost, "payment");
  const accounting = costStatus(cost, "cost_accounting");
  const files = costData?.attachments ?? [];

  const dates = [
    { title: "Issue Date", text: cost.issue_date },
    { title: "Received Date", text: cost.received_date },
    { title: "Due Date", text: cost.due_date },
    { title: "Accounted On", text: cost.accounted_at },
  ];
  const prices = [
    { title: "Net Price", price: cost.net_price },
    { title: "VAT Price", price: cost.tax_price },
    { title: "Gross Price", price: cost.gross_price },
  ];
  const labels = [
    { title: "Document Number", text: cost.number },
    { title: "Seller Tax Number", text: cost.seller_tax_code },
    { title: "Seller Bank Account", text: cost.seller_bank_account },
    { title: "Category", text: categoryLabel(cost.category) },
  ];

  return (
    <Detail
      isLoading={costIsLoading}
      markdown={costMarkdown(cost, costIsLoading ? undefined : costError)}
      navigationTitle={navigationTitle}
      actions={<ActionsCost cost={cost} reloadAfter={reloadBothAfter} afterDelete={afterDelete} />}
      metadata={
        <Detail.Metadata>
          {payment ? (
            <Detail.Metadata.TagList title="Payment">
              <Detail.Metadata.TagList.Item
                text={statusLabel(payment)}
                color={
                  { paid: Color.Green, unpaid: Color.Orange, partial_payment: Color.Orange }[payment.symbol] ??
                  Color.SecondaryText
                }
              />
            </Detail.Metadata.TagList>
          ) : null}
          {accounting ? (
            <Detail.Metadata.TagList title="Accounting">
              <Detail.Metadata.TagList.Item text={statusLabel(accounting)} />
            </Detail.Metadata.TagList>
          ) : null}

          {prices.map(({ title, price }) =>
            typeof price === "number" ? (
              <Detail.Metadata.Label key={title} title={title} text={formatPrice(price, cost.currency)} />
            ) : null,
          )}

          <Detail.Metadata.Separator />

          {dates.map(({ title, text }) =>
            text ? <Detail.Metadata.Label key={title} title={title} icon={Icon.Calendar} text={text} /> : null,
          )}

          {labels.map(({ title, text }) =>
            text ? <Detail.Metadata.Label key={title} title={title} text={text} /> : null,
          )}

          {files.map(({ file_name }, index) => (
            <Detail.Metadata.Label
              key={index}
              title={index === 0 ? "Files" : ""}
              icon={Icon.Paperclip}
              text={file_name ?? "Unnamed File"}
            />
          ))}
        </Detail.Metadata>
      }
    />
  );
}
