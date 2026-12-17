import { Action, ActionPanel, Clipboard, Form, Icon, LaunchProps, showToast, Toast, useNavigation } from "@raycast/api";
import { showFailureToast, useCachedPromise, useForm } from "@raycast/utils";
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

  const { handleSubmit, itemProps } = useForm<Values>({
    initialValues: { amount: args.amount ?? "", description: args.description ?? "" },
    validation: {
      description: (value) => (value?.trim() ? undefined : "Add a description, your customer sees it"),
      amount: (value) => {
        if (isOpenAmount)
          return value && !(parseAmount(value) > 0) ? "Enter a valid minimum or leave it empty" : undefined;
        return parseAmount(value ?? "") > 0 ? undefined : "Enter an amount, eg. 25,00";
      },
      redirectUrl: (value) => (value && !/^https?:\/\/\S+\.\S+/.test(value) ? "Enter a full URL" : undefined),
    },
    onSubmit: submit,
  });

  async function submit(values: Values) {
    if (submitting.current) return;
    const amount = parseAmount(values.amount);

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
      push(<PaymentLinksList found={link} />);
    } catch (error) {
      showFailureToast(error, { title: "Couldn't create payment link" });
    } finally {
      submitting.current = false;
    }
  }

  return (
    <Form
      isLoading={loadingProfiles}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Create Payment Link" icon={Icon.Link} onSubmit={handleSubmit} />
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
        {...itemProps.amount}
        title={isOpenAmount ? "Minimum Amount" : "Amount"}
        placeholder={isOpenAmount ? "Optional" : "25,00"}
      />
      <Form.Dropdown id="currency" title="Currency" storeValue>
        {CURRENCIES.map((currency) => (
          <Form.Dropdown.Item key={currency} value={currency} title={currency} />
        ))}
      </Form.Dropdown>
      <Form.TextField {...itemProps.description} title="Description" placeholder="Invoice 2026-041" />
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
        {...itemProps.redirectUrl}
        title="Redirect URL"
        placeholder="https://example.com/thanks"
        info="Where customers land after paying. Leave empty for Mollie's confirmation page."
      />
    </Form>
  );
}

export default withMollie(Command);
