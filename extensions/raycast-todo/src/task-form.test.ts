import assert from "node:assert/strict";
import test from "node:test";

import {
  buildInitialTaskFormValues,
  normalizeTaskFormValues,
  sanitizeSelectedComponents,
  type TaskFormValues,
} from "./task-form";

test("normalizeTaskFormValues trims text fields and deduplicates selected components", () => {
  const values: TaskFormValues = {
    summary: "  Ship extension  ",
    description: "  Description  ",
    components: ["frontend", "frontend", " backend ", ""],
    sprint: " 42 ",
  };

  assert.deepEqual(normalizeTaskFormValues(values), {
    summary: "Ship extension",
    description: "Description",
    components: ["frontend", "backend"],
    sprint: "42",
  });
});

test("buildInitialTaskFormValues always starts with an empty form", () => {
  assert.deepEqual(buildInitialTaskFormValues(), {
    summary: "",
    description: "",
    components: [],
    sprint: "",
  });
});

test("sanitizeSelectedComponents removes stale values and coerces non-strings", () => {
  assert.deepEqual(sanitizeSelectedComponents([" frontend ", "stale", 42, "42"], ["frontend", 42, "backend"]), [
    "frontend",
    "42",
  ]);
});
