import {
  Form,
  ActionPanel,
  Action,
  Icon,
  getPreferenceValues,
  openExtensionPreferences,
  popToRoot,
  showToast,
  Toast,
} from '@raycast/api';
import { finalizeEvent, verifyEvent } from 'nostr-tools/pure';
import { SimplePool, useWebSocketImplementation } from 'nostr-tools/pool';
import { hexToBytes } from '@noble/hashes/utils';
import WebSocket from 'ws';
import { decodePrivateKey, includeClient, loadPrivateKey, loadRelayURLs } from './utils';
import { showFailureToast } from '@raycast/utils';

useWebSocketImplementation(WebSocket);

type Values = {
  textarea: string;
};

export default function Command() {
  const hasKey = !!getPreferenceValues<{ privateKey?: string }>().privateKey;

  async function handleSubmit(values: Values) {
    const pool = new SimplePool();
    let relays: string[] = [];
    try {
      const privateKey = loadPrivateKey();
      if (privateKey) {
        const hexKey = decodePrivateKey(privateKey);
        const tags: string[][] = [];

        if (includeClient) {
          tags.push(['client', 'nostr-raycast']);
        }

        const event = finalizeEvent(
          {
            kind: 1,
            created_at: Math.floor(Date.now() / 1000),
            tags: tags,
            content: values.textarea,
          },
          hexToBytes(hexKey),
        );

        const verified = verifyEvent(event);

        if (verified) {
          relays = loadRelayURLs();
          const toast = await showToast({ style: Toast.Style.Animated, title: 'Publishing…' });
          // pool.publish returns one promise per relay; wait for all so failures are reported
          const results = await Promise.allSettled(pool.publish(relays, event));
          const ok = results.filter((r) => r.status === 'fulfilled').length;
          if (ok === 0) {
            const reason = results.find((r): r is PromiseRejectedResult => r.status === 'rejected')?.reason;
            toast.style = Toast.Style.Failure;
            toast.title = 'Failed to Publish';
            toast.message = `No relay accepted the note${reason ? `: ${String(reason)}` : ''}`;
            return;
          }
          toast.style = Toast.Style.Success;
          toast.title = 'Note Published';
          toast.message = `Accepted by ${ok} of ${relays.length} relays`;
          popToRoot();
        } else {
          showToast({
            style: Toast.Style.Failure,
            title: 'Failed to Publish',
            message: 'Event verification failed',
          });
        }
      }
    } catch (error) {
      console.error('Error publishing note:', error);
      showFailureToast(error, { title: 'Failed to Publish' });
    } finally {
      pool.close(relays);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          {hasKey ? <Action.SubmitForm title="Publish Note" onSubmit={handleSubmit} /> : null}
          <Action
            title={hasKey ? 'Open Extension Preferences' : 'Add Private Key'}
            icon={Icon.Gear}
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    >
      <Form.Description
        text={
          hasKey
            ? 'Publish a note to Nostr:'
            : 'Publishing needs your private key (nsec or hex). Press Return to add it in the extension preferences. View Trending Notes works without one.'
        }
      />
      <Form.TextArea id="textarea" title="Note content" placeholder="Enter your note here" />
    </Form>
  );
}
