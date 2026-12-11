import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import json2md from "json2md";
import { Team } from "../types";
import { mediaUrl, teamUrl } from "../utils";
import ClubSquad from "./squad";

export default function ClubDetails(props: { club: Team }) {
  const { club } = props;
  const { stadium } = club;

  return (
    <Detail
      navigationTitle={`${club.shortName} | Club`}
      markdown={json2md([
        { h1: club.mediaName },
        {
          img: {
            source: mediaUrl(club.imagery.teamLogo) ?? "",
            title: club.shortName,
          },
        },
      ])}
      metadata={
        stadium && (
          <Detail.Metadata>
            <Detail.Metadata.Label title="Stadium" text={stadium.name} />
            <Detail.Metadata.Label
              title="City"
              icon={Icon.Pin}
              text={stadium.cityName}
            />
            {stadium.address && (
              <Detail.Metadata.Label title="Address" text={stadium.address} />
            )}
            {stadium.capacity && (
              <Detail.Metadata.Label
                title="Capacity"
                text={stadium.capacity.toLocaleString()}
              />
            )}
            {stadium.yearOfConstruction && (
              <Detail.Metadata.Label
                title="Opened"
                text={String(stadium.yearOfConstruction)}
              />
            )}
          </Detail.Metadata>
        )
      }
      actions={
        <ActionPanel>
          <Action.Push
            title="Squad"
            icon={Icon.TwoPeople}
            target={<ClubSquad club={club} />}
          />
          <Action.OpenInBrowser url={teamUrl(club)} />
        </ActionPanel>
      }
    />
  );
}
