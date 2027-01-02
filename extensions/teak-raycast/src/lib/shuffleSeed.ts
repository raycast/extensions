import { randomInt } from "node:crypto";

export const newShuffleSeed = (): number => randomInt(0, 2_147_483_648);
