import { CONTINENT_BOUNDARIES, Continent, isContinent } from "../continents";
import { parseCount } from "../params";
import { generateRandomCoordinates } from "../transforms/generateCoordinates";
import { CommandDefinition } from "../types";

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
    let continent: Continent | undefined;
    if (region && region !== "global") {
      if (!isContinent(region)) {
        throw new Error(
          `Unknown region: "${region}". Valid regions: global, ${Object.keys(CONTINENT_BOUNDARIES).join(", ")}.`,
        );
      }
      continent = region;
    }
    return { output: generateRandomCoordinates(continent, parseCount(ctx.params.count)) };
  },
};

export const GENERATE_COORDINATE_COMMANDS: CommandDefinition[] = [generateRandomCoordinatesCommand];
