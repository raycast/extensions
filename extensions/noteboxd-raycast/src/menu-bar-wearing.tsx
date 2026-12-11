import { Icon, MenuBarExtra, open, showHUD } from '@raycast/api';
import { getWearingToday, logWearing } from './lib/api';
import { usePromise } from '@raycast/utils';
import { authorizeNoteboxd } from './lib/auth';
import { NOTEBOXD_URL } from './lib/helpers';

export default function MenuBarWearingCommand() {
  const { data: wearing, isLoading, error, revalidate } = usePromise(
    async () => {
      await authorizeNoteboxd(false);
      return getWearingToday(false);
    },
    [],
    { onError: () => {} },
  );
  const signedOut =
    error?.message === 'Not signed in to Noteboxd' ||
    (error as { status?: number } | undefined)?.status === 401;
  const refresh = async () => { await revalidate(); };

  const todayFirst = wearing?.today[0];
  const title = todayFirst ? todayFirst.fragrance.name : 'Noteboxd';
  const baseUrl = NOTEBOXD_URL;

  return (
    <MenuBarExtra icon={Icon.Droplets} title={title} isLoading={isLoading} tooltip="Noteboxd Wearing Today">
      {signedOut ? (
        <MenuBarExtra.Item
          title="Connect Noteboxd Account"
          icon={Icon.Key}
          onAction={() =>
            void authorizeNoteboxd(true)
              .then(() => refresh())
              .catch((err: Error) => showHUD(`Could not connect: ${err.message}`))
          }
        />
      ) : error ? (
        <>
          <MenuBarExtra.Item title="Could not load Wearing Today" icon={Icon.ExclamationMark} />
          <MenuBarExtra.Item title="Retry" icon={Icon.ArrowClockwise} onAction={() => void refresh()} />
        </>
      ) : (
        <>
          <MenuBarExtra.Section title="Wearing Today">
            {wearing?.today.length ? (
              wearing.today.map((entry) => (
                <MenuBarExtra.Item
                  key={entry.id}
                  title={`${entry.fragrance.brand.name} · ${entry.fragrance.name}`}
                  icon={Icon.CheckCircle}
                  onAction={() => void open(`${baseUrl}/fragrances/${entry.fragrance.slug}`)}
                />
              ))
            ) : (
              <MenuBarExtra.Item title="No scent logged yet today" icon={Icon.Circle} />
            )}
          </MenuBarExtra.Section>

          <MenuBarExtra.Section title="Quick Log from Cabinet">
            {(wearing?.cabinetPicks ?? []).slice(0, 6).map((pick) => (
              <MenuBarExtra.Item
                key={pick.id}
                title={`Wear ${pick.brand.name} · ${pick.name}`}
                onAction={() =>
                  void logWearing({ fragranceId: pick.id })
                    .then(async () => {
                      await showHUD(`Logged ${pick.brand.name} · ${pick.name} as wearing today`);
                      await refresh();
                    })
                    .catch((err: Error) => showHUD(`Could not log wearing: ${err.message}`))
                }
              />
            ))}
          </MenuBarExtra.Section>

          <MenuBarExtra.Section>
            <MenuBarExtra.Item
              title="Open Noteboxd"
              icon={Icon.Globe}
              onAction={() => void open(baseUrl)}
            />
          </MenuBarExtra.Section>
        </>
      )}
    </MenuBarExtra>
  );
}
