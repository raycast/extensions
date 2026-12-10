import { Icon, MenuBarExtra, open } from '@raycast/api';
import { getWearingToday, logWearing } from './lib/api';
import { usePromise } from '@raycast/utils';
import { authorizeNoteboxd, getApiBaseUrl } from './lib/auth';

export default function MenuBarWearingCommand() {
  const { data: wearing, isLoading, error, revalidate } = usePromise(
    async () => {
      await authorizeNoteboxd(false);
      return getWearingToday(false);
    },
    [],
    { onError: () => {} },
  );
  const signedIn = !error;
  const refresh = async () => { await revalidate(); };

  const todayFirst = wearing?.today[0];
  const title = todayFirst ? todayFirst.fragrance.name : 'Noteboxd';
  const baseUrl = getApiBaseUrl();

  return (
    <MenuBarExtra icon={Icon.Droplets} title={title} isLoading={isLoading} tooltip="Noteboxd Wearing Today">
      {!signedIn ? (
        <MenuBarExtra.Item
          title="Connect Noteboxd Account"
          icon={Icon.Key}
          onAction={() => void authorizeNoteboxd(true).then(() => refresh())}
        />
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
                  void logWearing({ fragranceId: pick.id }).then(() => refresh())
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
