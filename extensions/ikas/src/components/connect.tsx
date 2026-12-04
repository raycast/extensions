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
import { usePromise } from "@raycast/utils";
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

export function ConnectForm({ onConnected }: { onConnected: () => void }) {
  const [storeInput, setStoreInput] = useState("");
  const [storeError, setStoreError] = useState<string>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const storeName = parseStoreName(storeInput);

  function openPrivateApps() {
    if (!storeName) {
      setStoreError("Önce mağaza adını yaz");
      return;
    }
    open(privateAppsUrl(storeName));
  }

  async function connect(values: { storeName: string; clientId: string; clientSecret: string }) {
    const store = parseStoreName(values.storeName);
    if (!store) {
      setStoreError("magazam ya da magazam.myikas.com gibi bir mağaza adı yaz");
      return;
    }
    const clientId = values.clientId.trim();
    const clientSecret = values.clientSecret.trim();
    if (!clientId || !clientSecret) {
      await showToast({ style: Toast.Style.Failure, title: "Client ID ve Client Secret'ın ikisini de yapıştır" });
      return;
    }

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
  }

  return (
    <Form
      isLoading={isSubmitting}
      navigationTitle="ikas Mağazasını Bağla"
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Bağlan" icon={Icon.Plug} onSubmit={connect} />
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
        id="storeName"
        title="Mağaza Adı"
        placeholder="magazam ya da magazam.myikas.com"
        value={storeInput}
        error={storeError}
        onChange={(value) => {
          setStoreInput(value);
          setStoreError(undefined);
        }}
        info="Panel adresinde .myikas.com'dan önceki kısım."
      />
      <Form.Separator />
      <Form.TextField id="clientId" title="Client ID" placeholder="ikas'tan yapıştır" />
      <Form.PasswordField id="clientSecret" title="Client Secret" placeholder="ikas'tan yapıştır" />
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
