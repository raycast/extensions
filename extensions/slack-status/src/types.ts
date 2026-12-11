import { MutatePromise } from "@raycast/utils";
import { Profile } from "@slack/web-api/dist/response/UsersProfileGetResponse";
import { DndInfoResponse } from "@slack/web-api/dist/response/DndInfoResponse";
import { WebClient } from "@slack/web-api";

export type SlackStatus = {
  emojiCode: string;
  title: string;
  expiration?: number; // timestamp in milliseconds
};

export type SlackStatusPreset = {
  id?: string;
  emojiCode: string;
  title: string;
  defaultDuration: number; // 0 means "don't clear"
  pauseNotifications: boolean;
};

export type FormValues = {
  emoji: string;
  statusText: string;
  duration: string;
  pauseNotifications: boolean;
};

export type SlackWorkspace = {
  id: string; // "primary" for the OAuth / preference account, the Slack team ID for additional workspaces
  name: string;
  isPrimary: boolean;
  enabled: boolean; // whether status updates are sent to this workspace
  client: WebClient;
  profile?: Profile;
  dnd?: DndInfoResponse;
  error?: string;
};

export type SlackStatusData = {
  workspaces: SlackWorkspace[];
};

export type SlackMutatePromise = MutatePromise<SlackStatusData, undefined>;

export interface CommandLinkParams {
  presetId: string;
}
