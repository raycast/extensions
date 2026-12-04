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

const STEPS = `1. Mağaza adını yaz ve ⌘O ile ikas'ta Özel Uygulamalar sayfasını aç.
2. Yeni bir özel uygulama oluştur ve "Erişim İzinleri" bölümünde şunları işaretle:
   • Ürünler: Görüntüleme ve Düzenleme (Düzenleme stok ve fiyat güncellemek için)
   • Siparişler: Görüntüleme ve Düzenleme (Düzenleme kargoya vermek ve not eklemek için)
   • Müşteriler: Görüntüleme (Müşteri Ara için)
   Ürünler ve Siparişler'de Görüntüleme zorunlu, diğerleri isteğe bağlı.
3. Client ID ve Client Secret'ı buraya yapıştır. ikas secret'ı yalnızca bir kez gösterir.`;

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
        parseStoreName(value ?? "") ? undefined : "magazam ya da magazam.myikas.com gibi bir mağaza adı yaz",
      clientId: (value) => (value?.trim() ? undefined : "ikas'taki Client ID'yi yapıştır"),
      clientSecret: (value) => (value?.trim() ? undefined : "ikas'taki Client Secret'ı yapıştır"),
    },
    async onSubmit(form) {
      const store = parseStoreName(form.storeName) ?? "";
      const clientId = form.clientId.trim();
      const clientSecret = form.clientSecret.trim();

      setIsSubmitting(true);
      const toast = await showToast({ style: Toast.Style.Animated, title: "ikas'a bağlanılıyor…" });
      try {
        const reportedStore = await verifyCredentials({ storeName: store, clientId, clientSecret });
        await saveCredentials({ storeName: reportedStore || store, clientId, clientSecret });
        toast.style = Toast.Style.Success;
        toast.title = `${reportedStore || store} bağlandı`;
        onConnected();
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Bağlanılamadı";
        toast.message = error instanceof Error ? error.message : String(error);
      } finally {
        setIsSubmitting(false);
      }
    },
  });

  function openPrivateApps() {
    const storeName = parseStoreName(values.storeName ?? "");
    if (!storeName) {
      setValidationError("storeName", "Önce mağaza adını yaz");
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
          <Action.SubmitForm title="Bağlan" icon={Icon.Plug} onSubmit={handleSubmit} />
          <Action
            title="ikas'ta Özel Uygulamaları Aç"
            icon={Icon.Globe}
            shortcut={Keyboard.Shortcut.Common.Open}
            onAction={openPrivateApps}
          />
        </ActionPanel>
      }
    >
      <Form.Description title="Kurulum" text={STEPS} />
      <Form.TextField
        title="Mağaza Adı"
        placeholder="magazam ya da magazam.myikas.com"
        info="Panel adresinde .myikas.com'dan önceki kısım."
        {...itemProps.storeName}
      />
      <Form.Separator />
      <Form.TextField title="Client ID" placeholder="ikas'tan yapıştır" {...itemProps.clientId} />
      <Form.PasswordField title="Client Secret" placeholder="ikas'tan yapıştır" {...itemProps.clientSecret} />
    </Form>
  );
}

export function DisconnectAction() {
  return (
    <Action
      title="Mağaza Bağlantısını Kes"
      icon={Icon.Logout}
      style={Action.Style.Destructive}
      onAction={async () => {
        const confirmed = await confirmAlert({
          title: "ikas mağazanın bağlantısı kesilsin mi?",
          message: "Client ID ve Client Secret Raycast'ten silinir. Özel uygulama ikas'ta kalır.",
          primaryAction: { title: "Bağlantıyı Kes", style: Alert.ActionStyle.Destructive },
        });
        if (!confirmed) return;
        await clearCredentials();
        await showToast({ style: Toast.Style.Success, title: "ikas bağlantısı kesildi" });
        await popToRoot({ clearSearchBar: true });
      }}
    />
  );
}
