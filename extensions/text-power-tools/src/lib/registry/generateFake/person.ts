import { parseCount } from "../../params";
import { FAKE_LOCALE_OPTIONS, FakeGender, FakePersonField, generateFakePerson } from "../../transforms/faker/person";
import { CommandDefinition } from "../../types";

export const generateFakePersonCommand: CommandDefinition = {
  id: "textPowerTools.generateFakePerson",
  cliName: "cmd-generate-fake-person",
  title: "Generate Fake Person",
  category: "Generate",
  kind: "generate",
  customView: "optionList",
  keywords: ["faker", "fake", "person", "name", "first", "middle", "last", "title"],
  parameters: [
    {
      name: "field",
      label: "Field",
      type: "select",
      defaultValue: "fullName",
      requireInlineSelection: true,
      options: [
        { title: "Full Name", value: "fullName" },
        { title: "First Name", value: "firstName" },
        { title: "Middle Name", value: "middleName" },
        { title: "Last Name", value: "lastName" },
        { title: "Title / Prefix", value: "title" },
        { title: "Coherent Record (CSV)", value: "recordCsv" },
        { title: "Coherent Record (JSON)", value: "recordJson" },
      ],
    },
    {
      name: "gender",
      label: "Gender",
      type: "select",
      defaultValue: "any",
      options: [
        { title: "Any", value: "any" },
        { title: "Male", value: "male" },
        { title: "Female", value: "female" },
      ],
    },
    { name: "count", label: "Count", type: "number", defaultValue: "5", required: false },
    {
      name: "locale",
      label: "Locale",
      type: "select",
      defaultValue: "en",
      inline: false,
      options: FAKE_LOCALE_OPTIONS,
    },
  ],
  execute: (ctx) => ({
    output: generateFakePerson(
      (ctx.params.field as FakePersonField) || "fullName",
      (ctx.params.gender as FakeGender) || "any",
      parseCount(ctx.params.count, 5),
      ctx.params.locale || "en",
    ),
  }),
};
