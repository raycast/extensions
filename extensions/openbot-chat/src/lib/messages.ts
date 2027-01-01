import type { DeliveryStatus, UserIssue } from "./types";

export const COPY = {
  notInstalled: "OpenBot is not installed",
  automationOff: "OpenBot is not running, or Local scripts is off for all agents",
  agentNotFound: "Agent not found",
  messageTooLong: "Message too long",
  needsYou: "Needs You",
} as const;

export function sentMessageHud(agentName: string): string {
  return `Message sent to ${agentName}`;
}

const DRAFT_PREVIEW_LIMIT = 72;

function draftPreview(value: string): string {
  const plain = value.replace(/\s+/g, " ").trim();
  if (!plain) return "this message";
  if (plain.length <= DRAFT_PREVIEW_LIMIT) return plain;
  return `${plain.slice(0, DRAFT_PREVIEW_LIMIT - 1).trimEnd()}…`;
}

/** Section subtitle for Chat with OpenBot. A drafted message says that Enter sends it. */
export function chatSectionSubtitle(input: { agentCount: number; draft: string }): string {
  const trimmed = input.draft.trim();
  if (!trimmed) {
    const label = input.agentCount === 1 ? "agent" : "agents";
    return `${input.agentCount} ${label}`;
  }

  return `Enter sends "${draftPreview(trimmed)}"`;
}

export type IssueCopy = {
  title: string;
  message: string;
  readmeAction: boolean;
  markdown: string;
};

const SETUP_STEPS = [
  "1. Open OpenBot.",
  "2. Open the agent's settings.",
  "3. Select Permissions.",
  "4. Turn on Local scripts.",
  "5. Repeat for every agent you want to message from Raycast.",
].join("\n");

const SECURITY_NOTE =
  "Turning on Local scripts lets any program that runs as your macOS user message that agent. Turn it on only for agents you want those programs to reach.";

export function statusLabel(status: DeliveryStatus): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "starting":
      return "Starting";
    case "running":
      return "Running";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "interrupted":
      return "Interrupted";
    case "cancelled":
      return "Canceled";
  }
}

export function describeIssue(issue: UserIssue): IssueCopy {
  switch (issue) {
    case "not-installed":
      return {
        title: COPY.notInstalled,
        message: "Install OpenBot in the Applications folder, then turn on Local scripts for an agent.",
        readmeAction: false,
        markdown: [
          "# OpenBot is not installed",
          "",
          "Install OpenBot in the Applications folder, open it, and turn on Local scripts for each agent you want to message.",
          "",
          SETUP_STEPS,
        ].join("\n"),
      };
    case "automation-unavailable":
    case "connection-failed":
      return {
        title: COPY.automationOff,
        message: "Open the README for the Local scripts steps.",
        readmeAction: true,
        markdown: [
          "# OpenBot is not running, or Local scripts is off for all agents",
          "",
          "OpenBot only accepts messages from Raycast after Local scripts is on for at least one agent. The setting is off by default, and an agent cannot turn it on by itself.",
          "",
          SETUP_STEPS,
          "",
          "If OpenBot quit, open it again. This extension reads the new address and token on the next run.",
          "",
          SECURITY_NOTE,
        ].join("\n"),
      };
    case "unsafe-url":
      return {
        title: "OpenBot URL must use 127.0.0.1",
        message: "This extension only talks to 127.0.0.1. Check the url file in the automation folder.",
        readmeAction: true,
        markdown: [
          "# OpenBot URL must use 127.0.0.1",
          "",
          "The `url` file does not point at `127.0.0.1`. This extension will not send the token anywhere else.",
          "",
          SECURITY_NOTE,
        ].join("\n"),
      };
    case "unauthorized":
      return {
        title: "OpenBot rejected the token",
        message: "The token was read again and OpenBot still refused it. Try the command once more.",
        readmeAction: false,
        markdown: [
          "# OpenBot rejected the token",
          "",
          "The token was read again and OpenBot still refused it. Try the command once more.",
        ].join("\n"),
      };
    case "forbidden":
      return {
        title: "Request refused",
        message: "This agent does not allow Local scripts, or OpenBot refused the request.",
        readmeAction: false,
        markdown: [
          "# Request refused",
          "",
          "This agent does not allow Local scripts, or OpenBot refused the request. Reload the agent list after you change the setting.",
        ].join("\n"),
      };
    case "not-found":
      return {
        title: "Agent or delivery not found",
        message: "Reload the list and try again.",
        readmeAction: false,
        markdown: ["# Agent or delivery not found", "", "Reload the list and try again."].join("\n"),
      };
    case "payload-too-large":
      return {
        title: COPY.messageTooLong,
        message: "OpenBot accepts a message body of at most 32 KiB. Shorten the message and try again.",
        readmeAction: false,
        markdown: [
          "# Message too long",
          "",
          "OpenBot accepts a message body of at most 32 KiB. Shorten the message and try again.",
        ].join("\n"),
      };
    case "rate-limited":
      return {
        title: "Hourly limit reached",
        message: "This agent can accept 30 local script messages and routine runs per hour by default.",
        readmeAction: false,
        markdown: [
          "# Hourly limit reached",
          "",
          "This agent has reached the hourly limit for local script messages and routine runs. The default limit is 30 per hour. Reads do not count.",
        ].join("\n"),
      };
    case "invalid-response":
      return {
        title: "OpenBot returned an unexpected response",
        message: "Reload and try again.",
        readmeAction: false,
        markdown: ["# OpenBot returned an unexpected response", "", "Reload and try again."].join("\n"),
      };
    case "route-not-allowed":
      return {
        title: "That action is not available",
        message: "This version only reads agents, sends messages, and checks deliveries.",
        readmeAction: false,
        markdown: [
          "# That action is not available",
          "",
          "This version only reads agents, sends messages, and checks deliveries.",
        ].join("\n"),
      };
    case "no-authorized-agent":
      return {
        title: "No agent allows Local scripts",
        message: "Turn on Local scripts for at least one agent, then try again.",
        readmeAction: true,
        markdown: [
          "# No agent allows Local scripts",
          "",
          "Turn on Local scripts for at least one agent, then try again.",
          "",
          SETUP_STEPS,
          "",
          SECURITY_NOTE,
        ].join("\n"),
      };
    case "agent-not-found":
      return {
        title: COPY.agentNotFound,
        message: "No authorized agent matches that name or identifier. Nothing was sent.",
        readmeAction: false,
        markdown: [
          "# Agent not found",
          "",
          "No authorized agent matches that name or identifier. Nothing was sent.",
        ].join("\n"),
      };
    case "empty-message":
      return {
        title: "Enter a message",
        message: "The message was empty. Nothing was sent.",
        readmeAction: false,
        markdown: ["# Enter a message", "", "The message was empty. Nothing was sent."].join("\n"),
      };
  }
}
