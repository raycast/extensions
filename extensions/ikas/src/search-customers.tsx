import { Action, ActionPanel, Icon, Keyboard, List } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { DisconnectAction, RequireConnection } from "./components/connect";
import { ErrorView } from "./components/error-view";
import { searchCustomers, type Customer } from "./lib/api";
import { formatDateTime, formatMoney } from "./lib/format";
import { SearchOrders } from "./search-orders";

export default function Command() {
  return (
    <RequireConnection>
      <SearchCustomers />
    </RequireConnection>
  );
}

function SearchCustomers() {
  const [searchText, setSearchText] = useState("");
  const {
    data: customers,
    isLoading,
    error,
    revalidate,
  } = useCachedPromise(searchCustomers, [searchText], { keepPreviousData: true });

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && (customers?.length ?? 0) > 0}
      searchBarPlaceholder="Müşteri adı, e-posta ya da telefon"
      onSearchTextChange={setSearchText}
      throttle
    >
      {error ? (
        <ErrorView error={error} onReconnected={revalidate} />
      ) : (
        <>
          <List.EmptyView
            icon={searchText ? Icon.MagnifyingGlass : Icon.PersonCircle}
            title={searchText ? "Müşteri bulunamadı" : "Henüz müşteri yok"}
          />
          <List.Section title={searchText ? "Sonuçlar" : "Son Güncellenenler"}>
            {(customers ?? []).map((customer) => (
              <CustomerItem key={customer.id} customer={customer} />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}

function fullName(customer: Customer): string {
  return customer.fullName?.trim() || [customer.firstName, customer.lastName].filter(Boolean).join(" ") || "-";
}

function place(customer: Customer): string {
  const addresses = (customer.addresses ?? []).filter((address) => !address.deleted);
  const address = addresses.find((item) => item.isDefault) ?? addresses[0];
  return address ? [address.district?.name, address.city?.name].filter(Boolean).join(" / ") : "";
}

function CustomerItem({ customer }: { customer: Customer }) {
  const name = fullName(customer);
  const orders = customer.orderCount ?? 0;
  const city = place(customer);
  const M = List.Item.Detail.Metadata;

  return (
    <List.Item
      title={name}
      icon={Icon.PersonCircle}
      keywords={[customer.email ?? "", customer.phone ?? ""].filter(Boolean)}
      detail={
        <List.Item.Detail
          metadata={
            <M>
              <M.Label title="Sipariş Sayısı" text={String(orders)} />
              {/* ikas reports the total in the store's currency. */}
              <M.Label title="Toplam Harcama" text={formatMoney(customer.totalOrderPrice ?? 0, "TRY")} />
              {orders > 0 && (
                <M.Label title="Ortalama Sepet" text={formatMoney((customer.totalOrderPrice ?? 0) / orders, "TRY")} />
              )}
              <M.Label title="Son Sipariş" text={formatDateTime(customer.lastOrderDate)} />
              <M.Label title="İlk Sipariş" text={formatDateTime(customer.firstOrderDate)} />
              <M.Separator />
              {customer.phone && <M.Label title="Telefon" text={customer.phone} />}
              {customer.email && <M.Label title="E-posta" text={customer.email} />}
              {city && <M.Label title="Şehir" text={city} />}
              <M.Label title="Kayıt Tarihi" text={formatDateTime(customer.createdAt)} />
              {(customer.tags ?? []).length > 0 && (
                <M.TagList title="Etiketler">
                  {(customer.tags ?? []).map((tag) => (
                    <M.TagList.Item key={tag.name} text={tag.name} />
                  ))}
                </M.TagList>
              )}
              {customer.note && <M.Label title="Not" text={customer.note} />}
            </M>
          }
        />
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Siparişlerini Göster"
            icon={Icon.Receipt}
            target={<SearchOrders initialFilters={{ customer: { id: customer.id, name } }} />}
          />
          {customer.phone && (
            <Action.CopyToClipboard
              title="Telefonu Kopyala"
              icon={Icon.Phone}
              content={customer.phone}
              shortcut={{ modifiers: ["cmd", "shift"], key: "p" }}
            />
          )}
          {customer.email && (
            <Action.CopyToClipboard
              title="E-postayı Kopyala"
              icon={Icon.Envelope}
              content={customer.email}
              shortcut={{ modifiers: ["cmd", "shift"], key: "e" }}
            />
          )}
          <Action.CopyToClipboard
            title="Adını Kopyala"
            icon={Icon.Clipboard}
            content={name}
            shortcut={Keyboard.Shortcut.Common.Copy}
          />
          <ActionPanel.Section>
            <DisconnectAction />
          </ActionPanel.Section>
        </ActionPanel>
      }
    />
  );
}
