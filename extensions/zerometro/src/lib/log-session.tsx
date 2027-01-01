import { Action, ActionPanel, Form, Icon, Toast, showToast, useNavigation } from "@raycast/api";
import { showFailureToast, useForm } from "@raycast/utils";
import { randomUUID } from "crypto";
import { useState } from "react";
import { type GameStatus, type LibraryItem, type LogSessionResult, gameStatusLabels } from "../api/types";
import { listLibrary, logSession } from "../api/zerometro";
import { formatMinutes } from "./format";
import { useAccountPromise } from "./use-account-promise";

/** Mesmo limite do site: uma sessão tem no máximo 24 horas. */
const MAX_MINUTES = 24 * 60;
const MAX_NOTE = 500;
const STATUSES = Object.keys(gameStatusLabels).filter((s) => s !== "archived") as GameStatus[];

interface LogValues {
  gameId: string;
  duration: string;
  day: Date | null;
  platform: string;
  note: string;
}

/**
 * Action "Log Session" para o ⌘K de um jogo: abre o formulário de registrar sessão (o mesmo do
 * site), com o jogo já escolhido. `onLogged` roda depois que a sessão foi salva.
 */
export function LogSessionAction({ game, onLogged }: { game: LibraryItem; onLogged?: () => void }) {
  return (
    <Action.Push
      title="Log Session"
      icon={Icon.Clock}
      shortcut={{ macOS: { modifiers: ["cmd"], key: "l" }, Windows: { modifiers: ["ctrl"], key: "l" } }}
      target={<LogSessionForm game={game} onLogged={onLogged} />}
    />
  );
}

function LogSessionForm({ game, onLogged }: { game: LibraryItem; onLogged?: () => void }) {
  const { pop } = useNavigation();
  const library = useAccountPromise("library", async () => (await listLibrary()).items, [], {
    failureToastOptions: { title: "Couldn't load your library" },
  });
  const items = (library.data ?? []).filter((i) => i.status !== "archived");
  // Um id por formulário: se o envio falhar e for refeito, o servidor não duplica a sessão.
  const [clientId] = useState(() => randomUUID());

  const { handleSubmit, itemProps, setValue } = useForm<LogValues>({
    initialValues: {
      gameId: String(game.gameId),
      duration: "",
      day: new Date(),
      platform: "",
      note: "",
    },
    validation: {
      gameId: (value) => (value ? undefined : "Choose a game"),
      duration: (value) => {
        const minutes = parseDuration(value ?? "");
        if (minutes === null) return "Use 45, 1h30 or 1:30";
        if (minutes < 1 || minutes > MAX_MINUTES) return "Between 1 minute and 24 hours";
        return undefined;
      },
      day: (value) => {
        if (!value) return "Choose a day";
        if (localDay(value) > localDay(new Date())) return "Can't log a day in the future";
        return undefined;
      },
      platform: undefined,
      note: (value) => (value && value.trim().length > MAX_NOTE ? `Keep it under ${MAX_NOTE} characters` : undefined),
    },
    onSubmit: async (values) => {
      const minutes = parseDuration(values.duration);
      if (minutes === null || !values.day) return;
      const note = values.note.trim();
      const name = selectedGame.name;
      const toast = await showToast({ style: Toast.Style.Animated, title: `Logging ${name}…` });
      try {
        const result = await logSession({
          gameId: Number(values.gameId),
          minutes,
          playedOn: localDay(values.day),
          ...(note && { note }),
          ...(values.platform && { platform: values.platform }),
          clientId,
        });
        pop();
        onLogged?.();
        toast.style = Toast.Style.Success;
        toast.title = loggedMessage(name, minutes, result);
      } catch (error) {
        await toast.hide();
        await showFailureToast(error, { title: "Couldn't log the session" });
      }
    },
  });

  // O jogo escolhido agora (o do formulário, até a biblioteca carregar).
  const selectedGame = items.find((i) => String(i.gameId) === itemProps.gameId.value) ?? game;
  const platforms = [
    ...new Set([...selectedGame.platforms, ...(selectedGame.platformPlayed ? [selectedGame.platformPlayed] : [])]),
  ];

  return (
    <Form
      isLoading={library.isLoading}
      navigationTitle={`Log Session · ${game.name}`}
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Log Session" icon={Icon.Check} onSubmit={handleSubmit} />
        </ActionPanel>
      }
    >
      <Form.Dropdown
        title="Game"
        {...itemProps.gameId}
        onChange={(value) => {
          itemProps.gameId.onChange?.(value);
          // Outro jogo, outras plataformas: volta para "Last used".
          setValue("platform", "");
        }}
      >
        {STATUSES.map((status) => {
          const group = items.filter((i) => i.status === status).toSorted((a, b) => a.name.localeCompare(b.name));
          if (group.length === 0) return null;
          return (
            <Form.Dropdown.Section key={status} title={gameStatusLabels[status]}>
              {group.map((item) => (
                <Form.Dropdown.Item key={item.gameId} value={String(item.gameId)} title={item.name} />
              ))}
            </Form.Dropdown.Section>
          );
        })}
      </Form.Dropdown>

      <Form.TextField
        title="Duration"
        placeholder="45, 1h30 or 1:30"
        info="Hours and minutes played in this session."
        {...itemProps.duration}
      />

      <Form.DatePicker title="Day" type={Form.DatePicker.Type.Date} max={new Date()} {...itemProps.day} />

      {platforms.length >= 2 && (
        <Form.Dropdown
          title="Platform"
          info="Where you played. Empty uses the last one used for this game."
          {...itemProps.platform}
        >
          <Form.Dropdown.Item value="" title="Last used" />
          {platforms.map((platform) => (
            <Form.Dropdown.Item key={platform} value={platform} title={platform} />
          ))}
        </Form.Dropdown>
      )}

      <Form.TextArea
        title="Note"
        placeholder="Where you left off (optional)"
        info={`Up to ${MAX_NOTE} characters.`}
        {...itemProps.note}
      />
    </Form>
  );
}

/**
 * Duração digitada: "90", "45m", "1h30", "1h 30m", "2h" ou "1:30". Devolve minutos, ou null se
 * não der para ler.
 */
export function parseDuration(text: string): number | null {
  const value = text.trim().toLowerCase();
  const clock = /^(\d+)\s*:\s*(\d{1,2})$/.exec(value);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const hours = /^(\d+)\s*h\s*(\d{1,2})?\s*(?:m|min)?$/.exec(value);
  if (hours) return Number(hours[1]) * 60 + Number(hours[2] ?? 0);
  const minutes = /^(\d+)\s*(?:m|min)?$/.exec(value);
  if (minutes) return Number(minutes[1]);
  return null;
}

/** AAAA-MM-DD no fuso do aparelho. Não usar toISOString: em UTC-3 pode cair no dia seguinte. */
function localDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Frase para o aviso depois de registrar, no mesmo estilo do Stop Session. */
function loggedMessage(name: string, minutes: number, result: LogSessionResult): string {
  const parts = [`${name} · ${formatMinutes(minutes)} logged`, `${formatMinutes(result.dayTotalMinutes)} that day`];
  if (result.streak.current > result.streak.before) parts.push(`streak ${result.streak.current} 🔥`);
  if (result.statusChangedTo) parts.push(`→ ${gameStatusLabels[result.statusChangedTo]}`);
  return parts.join(" · ");
}
