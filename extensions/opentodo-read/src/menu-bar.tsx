import {
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  MenuBarExtra,
  open,
  openExtensionPreferences,
  showHUD,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { readApi } from "./connections";
import { errorMessage } from "./lib/http";
import type { Article } from "./lib/read";

/** A menu closes on a click, so a failure is shown over the screen. */
const act = (action: () => Promise<unknown>) => async () => {
  try {
    await action();
  } catch (error) {
    await showHUD(`OpenTodo Read: ${errorMessage(error)}`);
  }
};

export default function MenuBar() {
  const { serverUrl } = getPreferenceValues<Preferences>();
  // The address is a cache key: another server never shows the articles of the last one.
  const { data, isLoading, error, revalidate } = useCachedPromise(
    async (server: string) => (server ? (await readApi().today()).picks : []),
    [serverUrl],
    { onError: () => undefined },
  );
  const left = data?.filter((article) => !article.read) ?? [];
  const openArticle = async (article: Article) => {
    await open(/^https?:/i.test(article.url) ? article.url : readApi().articleUrl(article.id));
    await readApi().setArticle(article.id, { read: true });
    revalidate();
  };
  return (
    <MenuBarExtra
      icon={Icon.Book}
      isLoading={isLoading}
      title={left.length > 0 ? String(left.length) : undefined}
      tooltip="OpenTodo Read: articles left of today's five"
    >
      {error && (
        <MenuBarExtra.Item title={errorMessage(error)} icon={Icon.Warning} onAction={openExtensionPreferences} />
      )}
      <MenuBarExtra.Section title="Today's Five">
        {data?.map((article) => (
          <MenuBarExtra.Item
            key={article.id}
            icon={article.read ? Icon.CheckCircle : Icon.Circle}
            title={article.title}
            subtitle={article.source}
            tooltip={article.why}
            onAction={act(() => openArticle(article))}
          />
        ))}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title="Show in Raycast"
          icon={Icon.List}
          onAction={act(() => launchCommand({ name: "todays-five", type: LaunchType.UserInitiated }))}
        />
        <MenuBarExtra.Item
          title="Open OpenTodo Read"
          icon={Icon.Globe}
          onAction={act(() => open(readApi().http.baseUrl))}
        />
        <MenuBarExtra.Item title="Refresh" icon={Icon.ArrowClockwise} onAction={() => revalidate()} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
