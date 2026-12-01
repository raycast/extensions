import { listPairedTvs, resolveActiveTv } from "../core/device-registry";
import { fetchRichTvStatus } from "../core/router";

type Input = {
  /**
   * Optional name of a specific paired Android TV to inspect. Defaults to the active TV.
   */
  tvName?: string;
};

export default async function tool(input: Input) {
  const [allTvs, activeTv] = await Promise.all([listPairedTvs(), resolveActiveTv()]);
  if (allTvs.length === 0) {
    return JSON.stringify({
      pairedTvsCount: 0,
      message: "No Android TVs are paired yet. Ask the user to run 'Pair & Manage Android TVs'.",
    });
  }

  const target =
    (input.tvName ? allTvs.find((t) => t.name.toLowerCase().includes(input.tvName!.toLowerCase())) : undefined) ??
    activeTv ??
    allTvs[0];

  const { snapshot, castStatus } = await fetchRichTvStatus(target);

  return JSON.stringify({
    activeTv: {
      id: target.id,
      name: target.name,
      ip: target.endpoints.ip,
      online: snapshot.online,
      poweredOn: snapshot.poweredOn,
      volumePercent: snapshot.volumePercent,
      muted: snapshot.volumeMuted,
      activeApp: snapshot.appName,
      nowPlaying: snapshot.mediaTitle
        ? {
            title: snapshot.mediaTitle,
            subtitle: snapshot.mediaSubtitle,
            playerState: snapshot.playerState,
            currentTimeSeconds: castStatus?.currentTime,
            durationSeconds: castStatus?.duration,
          }
        : null,
    },
    pairedTvs: allTvs.map((t) => ({ id: t.id, name: t.name, ip: t.endpoints.ip })),
  });
}
