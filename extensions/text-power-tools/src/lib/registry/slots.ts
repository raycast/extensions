import { CommandDefinition } from "../types";
import { pasteTextSlotCommand } from "./slots/pasteTextSlot";
import { setTextSlotCommand } from "./slots/setTextSlot";
import { spreadPasteCommand } from "./slots/spreadPaste";

export { pasteTextSlotCommand, setTextSlotCommand, spreadPasteCommand };

export const SLOT_COMMANDS: CommandDefinition[] = [pasteTextSlotCommand, setTextSlotCommand, spreadPasteCommand];
