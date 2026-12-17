import { Action, ActionPanel, Clipboard, Form, Icon, LaunchProps, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useRef, useState } from "react";
import { parseAmount } from "./format";
import { Method, mollie, PaymentLink, toAmount, useProfiles, withMollie } from "./mollie";
import { PaymentLinksList } from "./payment-links";

const CURRENCIES = ["EUR", "GBP", "CHF", "USD", "DKK", "NOK", "SEK", "PLN"];

interface Values {
  profileId?: string;
  amount: string;
  currency: string;
  description: string;
  isOpenAmount: boolean;
  isReusable: boolean;
  allowedMethods: string[];
  redirectUrl: string;
  expiresAt: Date | null;
}

function Command({ arguments: args }: LaunchProps<{ arguments: Arguments.CreatePaymentLink }>) {
  const { push } = useNavigation();
  const [isOpenAmount, setIsOpenAmount] = useState(false);
  const [profileId, setProfileId] = useState<string>();
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});

  const { data: profiles = [], isLoading: loadingProfiles } = useProfiles();
  const activeProfile = profileId ?? profiles[0]?.id;
  const { data: methods = [] } = useCachedPromise(
    async (profileId?: string) =>
      profileId
        ? (await mollie<{ _embedded: { methods: Method[] } }>("/methods", { params: { profileId } }))._embedded.methods
        : [],
    [activeProfile],
  );

  const submitting = useRef(false);

  async function submit(values: Values) {
    if (submitting.current) return;
    const amount = parseAmount(values.amount);
    const next: typeof errors = {};
    if (!values.description.trim()) next.description = "Add a description, your customer sees it";
    if (!isOpenAmount && !(amount > 0)) next.amount = "Enter an amount, e.g. 25,00";
    if (isOpenAmount && values.amount && !(amount > 0)) next.amount = "Enter a valid minimum or leave it empty";
    if (values.redirectUrl && !/^https?:\/\/\S+\.\S+/.test(values.redirectUrl)) next.redirectUrl = "Enter a full URL";
    setErrors(next);
    if (Object.keys(next).length) return;

    const profile = values.profileId || activeProfile;
    if (!profile) {
      showFailureToast(new Error("Your Mollie profiles are still loading, try again in a moment"), {
        title: "Couldn't create payment link",
      });
      return;
    }
    const money = amount > 0 ? toAmount(amount, values.currency) : undefined;
    submitting.current = true;
    const toast = await showToast(Toast.Style.Animated, "Creating payment link…");
    try {
      const link = await mollie<PaymentLink>("/payment-links", {
        method: "POST",
        body: {
          profileId: profile,
          description: values.description.trim(),
          ...(isOpenAmount ? { minimumAmount: money } : { amount: money }),
          reusable: values.isReusable,
          allowedMethods: values.allowedMethods.length ? values.allowedMethods : undefined,
          redirectUrl: values.redirectUrl || undefined,
          expiresAt: values.expiresAt?.toISOString(),
        },
      });
      await Clipboard.copy(link._links.paymentLink.href);
      Object.assign(toast, { style: Toast.Style.Success, title: "Link copied to clipboard" });
      push(<PaymentLinksList selectedId={link.id} />);
    } catch (error) {
      showFailureToast(error, { title: "Couldn't create payment link" });
    } finally {
      submitting.current = false;
    }
  }

  const clear = (field: keyof Values) => () => errors[field] && setErrors({ ...errors, [field]: undefined });

  return (
    <Form
      isLoading={loadingProfiles}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Payment Link" icon={Icon.Link} onSubmit={submit} />
        </ActionPanel>
      }
    >
      {profiles.length > 1 && (
        <Form.Dropdown id="profileId" title="Profile" storeValue onChange={setProfileId}>
          {profiles.map((profile) => (
            <Form.Dropdown.Item key={profile.id} value={profile.id} title={profile.name} />
          ))}
        </Form.Dropdown>
      )}
      <Form.TextField
        id="amount"
        title={isOpenAmount ? "Minimum Amount" : "Amount"}
        placeholder={isOpenAmount ? "Optional" : "25,00"}
        defaultValue={args.amount}
        error={errors.amount}
        onChange={clear("amount")}
      />
      <Form.Dropdown id="currency" title="Currency" storeValue>
        {CURRENCIES.map((currency) => (
          <Form.Dropdown.Item key={currency} value={currency} title={currency} />
        ))}
      </Form.Dropdown>
      <Form.TextField
        id="description"
        title="Description"
        placeholder="Invoice 2026-041"
        defaultValue={args.description}
        error={errors.description}
        onChange={clear("description")}
      />
      <Form.Checkbox
        id="isOpenAmount"
        label="Customer chooses the amount"
        value={isOpenAmount}
        onChange={setIsOpenAmount}
      />
      <Form.Checkbox id="isReusable" label="Can be paid more than once" storeValue />
      <Form.Separator />
      <Form.TagPicker id="allowedMethods" title="Methods" placeholder="All enabled methods">
        {methods.map((method) => (
          <Form.TagPicker.Item
            key={method.id}
            value={method.id}
            title={method.description}
            icon={method.image.size2x}
          />
        ))}
      </Form.TagPicker>
      <Form.DatePicker id="expiresAt" title="Expires" />
      <Form.TextField
        id="redirectUrl"
        title="Redirect URL"
        placeholder="https://example.com/thanks"
        info="Where customers land after paying. Leave empty for Mollie's confirmation page."
        error={errors.redirectUrl}
        onChange={clear("redirectUrl")}
      />
    </Form>
  );
}

export default withMollie(Command);
