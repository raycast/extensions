import { parseCount } from "../../params";
import { FakeInternetField, generateFakeInternet } from "../../transforms/faker/internet";
import { CommandDefinition } from "../../types";

export const generateFakeInternetCommand: CommandDefinition = {
  id: "textPowerTools.generateFakeInternet",
  cliName: "cmd-generate-fake-internet",
  title: "Generate Fake Internet Data",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: [
    "faker",
    "fake",
    "internet",
    "ipv4",
    "ipv6",
    "domain",
    "email",
    "username",
    "filepath",
    "url",
    "mac",
    "mime",
    "extension",
    "semver",
  ],
  parameters: [
    {
      name: "field",
      label: "Field",
      type: "select",
      defaultValue: "email",
      requireInlineSelection: true,
      options: [
        { title: "IPv4 Address", value: "ipv4" },
        { title: "IPv6 Address", value: "ipv6" },
        { title: "Domain", value: "domain" },
        { title: "Email", value: "email" },
        { title: "Username", value: "username" },
        { title: "File Path", value: "filepath" },
        { title: "URL", value: "url" },
        { title: "MAC Address", value: "macAddress" },
        { title: "MIME Type", value: "mimeType" },
        { title: "File Extension", value: "fileExtension" },
        { title: "Semver Version", value: "semver" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
    {
      name: "emailDomain",
      label: "Email Domain (optional)",
      type: "text",
      placeholder: "example.test",
      defaultValue: "",
      required: false,
      inline: false,
    },
  ],
  execute: (ctx) => ({
    output: generateFakeInternet((ctx.params.field as FakeInternetField) || "email", parseCount(ctx.params.count, 5), {
      emailDomain: ctx.params.emailDomain,
    }),
  }),
};
