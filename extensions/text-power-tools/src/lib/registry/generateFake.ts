import { CommandDefinition } from "../types";
import { generateFakeDateTimeCommand } from "./generateFake/dateTime";
import { generateFakeInternetCommand } from "./generateFake/internet";
import { generateFakeLocationCommand } from "./generateFake/location";
import { generateFakePersonCommand } from "./generateFake/person";
import { generateFakeThingsTextCommand } from "./generateFake/thingsText";

export {
  generateFakeDateTimeCommand,
  generateFakeInternetCommand,
  generateFakeLocationCommand,
  generateFakePersonCommand,
  generateFakeThingsTextCommand,
};

export const GENERATE_FAKE_COMMANDS: CommandDefinition[] = [
  generateFakePersonCommand,
  generateFakeLocationCommand,
  generateFakeInternetCommand,
  generateFakeDateTimeCommand,
  generateFakeThingsTextCommand,
];
