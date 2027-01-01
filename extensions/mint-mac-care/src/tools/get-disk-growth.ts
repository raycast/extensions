import { readDiskGrowth, readyMintCLI } from "../mint-ai";

type Input = {
  /** How many days back to compare, from 1 to 30. Use 7 unless the person names a period. */
  days?: number;
};

/**
 * What grew on the Mac's disk over the last days, read as Show Disk Growth reads it: by group of Mint's last Scan and
 * by folder, from the records Mint keeps at each Scan, with the date of the newest (review 12-03 C-F8). Read-only.
 */
export default async function tool(input: Input) {
  const cli = readyMintCLI();
  const days = Math.min(30, Math.max(1, Math.round(input.days ?? 7)));
  return readDiskGrowth(cli, days);
}
