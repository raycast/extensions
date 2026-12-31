import { Action, ActionPanel, Detail } from "@raycast/api";
import { formatDate } from "date-fns";
import json2md from "json2md";
import { Player as PlayerType } from "../types";
import { siteUrl } from "../utils";

export default function Player(player: PlayerType) {
  return (
    <Detail
      navigationTitle={`${player.shortName} | Profile & Stats`}
      markdown={json2md([
        { h1: player.shortName },
        ...(player.playerImage
          ? [{ img: { source: player.playerImage } }]
          : []),
      ])}
      metadata={
        <Detail.Metadata>
          <Detail.Metadata.Label
            title="Nationality"
            icon={player.nationalityImage}
            text={player.nationality}
          />
          <Detail.Metadata.Label
            title="Date of Birth"
            text={formatDate(player.dateOfBirth, "dd MMM yyyy")}
          />
          {player.height && (
            <Detail.Metadata.Label
              title="Height"
              text={`${player.height} cm`}
            />
          )}
          {player.weight && (
            <Detail.Metadata.Label
              title="Weight"
              text={`${player.weight} kg`}
            />
          )}
          <Detail.Metadata.Separator />
          <Detail.Metadata.Label title="Position" text={player.roleLabel} />
          {player.bibNumber && (
            <Detail.Metadata.Label
              title="Shirt Number"
              text={player.bibNumber}
            />
          )}
        </Detail.Metadata>
      }
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            url={`${siteUrl}/players/${player.playerSlug}`}
          />
        </ActionPanel>
      }
    />
  );
}
