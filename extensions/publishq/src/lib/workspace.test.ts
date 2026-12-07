import { describe, expect, it } from "vitest";
import { buildCreateWorkspaceRequest, validateWorkspace } from "./workspace";

describe("validateWorkspace", () => {
  it("needs a name of at most 50 characters and a description of at most 500", () => {
    expect(validateWorkspace({ name: " ", description: "", color: "#6366f1" }).name).toBeDefined();
    expect(validateWorkspace({ name: "a".repeat(51), description: "", color: "#6366f1" }).name).toBeDefined();
    expect(
      validateWorkspace({ name: "Client", description: "d".repeat(501), color: "#6366f1" }).description,
    ).toBeDefined();
    expect(validateWorkspace({ name: "Client", description: "", color: "#6366f1" })).toEqual({});
  });
});

describe("buildCreateWorkspaceRequest", () => {
  it("trims and leaves out an empty description", () => {
    expect(buildCreateWorkspaceRequest({ name: " Client A ", description: " ", color: "#2563eb" })).toEqual({
      name: "Client A",
      color: "#2563eb",
    });
    expect(buildCreateWorkspaceRequest({ name: "B", description: "Agency", color: "#2563eb" }).description).toBe(
      "Agency",
    );
  });
});
