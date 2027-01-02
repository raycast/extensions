import { parseCount } from "../../params";
import { FakeLocationField, generateFakeLocation } from "../../transforms/faker/location";
import { CommandDefinition } from "../../types";

export const generateFakeLocationCommand: CommandDefinition = {
  id: "textPowerTools.generateFakeLocation",
  cliName: "cmd-generate-fake-location",
  title: "Generate Fake Location",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: ["faker", "fake", "location", "address", "city", "country", "phone", "zip", "coordinates", "gps"],
  parameters: [
    {
      name: "field",
      label: "Field",
      type: "select",
      defaultValue: "city",
      requireInlineSelection: true,
      options: [
        { title: "Continent", value: "continent" },
        { title: "Country", value: "country" },
        { title: "Country Code", value: "countryCode" },
        { title: "State / Region", value: "state" },
        { title: "City", value: "city" },
        { title: "District / County", value: "district" },
        { title: "Street Address", value: "address" },
        { title: "ZIP / Postal Code", value: "zipCode" },
        { title: "Phone Number", value: "phoneNumber" },
        { title: "Coherent Record (CSV)", value: "recordCsv" },
        { title: "Coherent Record (JSON)", value: "recordJson" },
        { title: "Coordinates (Global)", value: "coordinatesGlobal" },
        { title: "Coordinates (Africa)", value: "coordinatesAfrica" },
        { title: "Coordinates (Asia)", value: "coordinatesAsia" },
        { title: "Coordinates (Europe)", value: "coordinatesEurope" },
        { title: "Coordinates (North America)", value: "coordinatesNorthAmerica" },
        { title: "Coordinates (South America)", value: "coordinatesSouthAmerica" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
  ],
  execute: (ctx) => ({
    output: generateFakeLocation((ctx.params.field as FakeLocationField) || "city", parseCount(ctx.params.count, 5)),
  }),
};
