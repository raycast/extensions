import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  Keyboard,
  List,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { useForm, usePromise } from "@raycast/utils";
import { useState, type ReactNode } from "react";
import { clearCredentials, getCredentials, parseStoreName, privateAppsUrl, saveCredentials } from "../lib/credentials";
import { verifyCredentials } from "../lib/ikas";

const STEPS = `1. Enter your store name and press ⌘O to open Private Apps (Özel Uygulamalar) in ikas.
2. Create a new private app and tick these under Access Permissions (Erişim İzinleri):
   • Products: View and Edit (Edit is for updating stock and prices)
   • Orders: View and Edit (Edit is for shipping orders and adding notes)
   • Customers: View (for Search Customers)
   View for Products and Orders is required, the rest is optional.
3. Paste the Client ID and Client Secret here. ikas shows the secret only once.`;

/** Shows the connect form until the store is connected, then the command itself. */
export function RequireConnection({ children }: { children: ReactNode }) {
  const { data: credentials, isLoading, revalidate } = usePromise(getCredentials);

  if (isLoading && !credentials) return <List isLoading />;
  if (!credentials) return <ConnectForm onConnected={revalidate} />;
  return <>{children}</>;
}

interface ConnectValues {
  storeName: string;
  clientId: string;
  clientSecret: string;
}

/**
 * navigationTitle is only for the pushed reconnect form; shown as the command's first screen the
 * form keeps the command's own title.
 */
export function ConnectForm({ onConnected, navigationTitle }: { onConnected: () => void; navigationTitle?: string }) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { handleSubmit, itemProps, values, setValidationError } = useForm<ConnectValues>({
    validation: {
      storeName: (value) =>
        parseStoreName(value ?? "") ? undefined : "Enter a store name such as mystore or mystore.myikas.com",
      clientId: (value) => (value?.trim() ? undefined : "Paste the Client ID from ikas"),
      clientSecret: (value) => (value?.trim() ? undefined : "Paste the Client Secret from ikas"),
    },
    async onSubmit(form) {
      const store = parseStoreName(form.storeName) ?? "";
      const clientId = form.clientId.trim();
      const clientSecret = form.clientSecret.trim();

      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "Connecting to ikas…" });
      try {
        const reportedStore = await verifyCredentials({ storeName: store, clientId, clientSecret });
        await saveCredentials({ storeName: reportedStore || store, clientId, clientSecret });
        toast.style = Toast.Style.Success;
        toast.title = `Connected ${reportedStore || store}`;
        onConnected();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not connect";
        toast.message = error instanceof Error ? error.message : String(error);
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  function openPrivateApps() {
    const storeName = parseStoreName(values.storeName ?? "");
    if (!storeName) {
      setValidationError("storeName", "Enter the store name first");
      return;
    }
    open(privateAppsUrl(storeName));
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle={navigationTitle}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Connect" icon={Icon.Plug} onSubmit={handleSubmit} />
          <Action
            // eslint-disable-next-line @raycast/prefer-title-case -- ikas writes its name in lowercase
            title="Open Private Apps in ikas"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={openPrivateApps}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Setup" text={STEPS} />
      <Form.TextField
        title="Store Name"
        placeholder="mystore or mystore.myikas.com"
        info="The part before .myikas.com in your admin address."
        {...itemProps.storeName}
      />
      <Form.Separator />
      <Form.TextField title="Client ID" placeholder="Paste from ikas" {...itemProps.clientId} />
      <Form.PasswordField title="Client Secret" placeholder="Paste from ikas" {...itemProps.clientSecret} />
    </Form>
  );
}

export function DisconnectAction() {
  return (
    <Action
      title="Disconnect Store"
      icon={Icon.Logout}
      style={Action.Style.Destructive}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "Disconnect your ikas store?",
          message: "The Client ID and Client Secret are removed from Raycast. The private app stays in ikas.",
          primaryAction: { title: "Disconnect", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) return;
        await clearCredentials();
        await showToast({ style: Toast.Style.Success, title: "Disconnected from ikas" });
        await popToRoot({ clearSearchBar: true });
      }}
    />
  );
}
