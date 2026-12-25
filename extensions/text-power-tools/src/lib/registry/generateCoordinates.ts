import { Continent } from "../continents";
import { CommandDefinition } from "../types";
import { generateRandomCoordinates } from "../transforms/generateCoordinates";

function parseCount(raw: string | undefined, fallback = 5): number {
  const n = raw === undefined || raw === "" ? fallback : Number.parseInt(raw, 10);
  if (Number.isNaN(n) || n < 1) {
    throw new Error("Count must be a positive integer.");
  }
  return n;
}

export const generateRandomCoordinatesCommand: CommandDefinition = {
  id: "textPowerTools.generateRandomCoordinates",
  title: "Generate Random Coordinates",
  category: "GenerateFakeData",
  kind: "generate",
  keywords: ["gps", "lat", "lon", "coordinates", "wgs84"],
  parameters: [
    {
      name: "region",
      label: "Region",
      type: "select",
      defaultValue: "global",
      options: [
        { title: "Global", value: "global" },
        { title: "Africa", value: "Africa" },
        { title: "Asia", value: "Asia" },
        { title: "Europe", value: "Europe" },
        { title: "North America", value: "NorthAmerica" },
        { title: "South America", value: "SouthAmerica" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => {
    const region = ctx.params.region;
    const continent = region && region !== "global" ? (region as Continent) : undefined;
    return { output: generateRandomCoordinates(continent, parseCount(ctx.params.count)) };
  },
};

export const GENERATE_COORDINATE_COMMANDS: CommandDefinition[] = [generateRandomCoordinatesCommand];
