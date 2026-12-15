import { Icon, LaunchType, MenuBarExtra, launchCommand, open, showHUD } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { NotLoggedInError } from "./api/auth";
import { getTimer, stopTimer } from "./api/zerometro";
import { elapsedMinutes, formatMinutes, gameUrl, stoppedMessage } from "./lib/format";
import { useAccountPromise } from "./lib/use-account-promise";

const MAX_TITLE = 22;

export default function Command() {
  // Guarda quando o estado chegou: o tempo decorrido conta a partir daí, mesmo vindo do cache.
  // Em segundo plano não dá para abrir o login: sem sessão, mostra o "Entrar" no menu.
  const { data, isLoading, error, revalidate } = useAccountPromise(
    "menu-bar-timer",
    async () => ({ state: await getTimer({ interactive: false }), fetchedAt: Date.now() }),
    [],
  );
  const loggedOut = error instanceof NotLoggedInError;
  // O cache pode guardar um timer de antes de sair: sem sessão, não mostra nada dele.
  const active = loggedOut ? null : (data?.state.active ?? null);
  const elapsed = data && active ? formatMinutes(elapsedMinutes(data.state, data.fetchedAt)) : undefined;

  return (
    <MenuBarExtra
      icon={Icon.GameController}
      title={active ? `${truncate(active.gameName)} · ${elapsed}` : undefined}
      tooltip={active ? `${active.gameName}: ${elapsed}` : loggedOut ? "Sign in to Zerômetro" : "No timer running"}
      isLoading={isLoading}
    >
      {loggedOut ? (
        <MenuBarExtra.Item
          title="Sign in to Zerômetro…"
          icon={Icon.Person}
          onAction={async () => {
            try {
              await getTimer();
              revalidate();
            } catch (loginError) {
              await showFailureToast(loginError, { title: "Couldn't sign in" });
            }
          }}
        />
      ) : error ? (
        <MenuBarExtra.Item title="Couldn't reach Zerômetro" icon={Icon.Warning} />
      ) : active ? (
        <>
          <MenuBarExtra.Section title={`${active.gameName} · ${elapsed}`}>
            <MenuBarExtra.Item
              title="Stop Session"
              icon={Icon.Stop}
              onAction={async () => {
                try {
                  const result = await stopTimer();
                  await showHUD(`■ ${stoppedMessage(result)}`);
                  revalidate();
                } catch (stopError) {
                  await showFailureToast(stopError, { title: "Couldn't stop the timer" });
                }
              }}
            />
            <MenuBarExtra.Item
              title="Open in Zerômetro"
              icon={Icon.Globe}
              onAction={() => open(gameUrl(active.igdbId))}
            />
          </MenuBarExtra.Section>
          <MenuBarExtra.Section>
            <MenuBarExtra.Item title="Switch Game…" icon={Icon.Switch} onAction={openStart} />
          </MenuBarExtra.Section>
        </>
      ) : (
        <MenuBarExtra.Section title="No timer running">
          <MenuBarExtra.Item title="Start Session…" icon={Icon.Play} onAction={openStart} />
        </MenuBarExtra.Section>
      )}
    </MenuBarExtra>
  );
}

async function openStart() {
  try {
    await launchCommand({ name: "start-session", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't open Start Session" });
  }
}

function truncate(name: string) {
  return name.length > MAX_TITLE ? `${name.slice(0, MAX_TITLE - 1).trimEnd()}…` : name;
}
