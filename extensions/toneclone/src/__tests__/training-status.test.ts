import test from "node:test";
import assert from "node:assert/strict";
import { isPersonaTrained } from "../utils/training-status.ts";

// The backend serializes Persona.TrainingStatus as UNTRAINED, PENDING,
// TRAINING, READY or ERROR (backend/pkg/types/persona.go).
test("a persona whose training finished (READY) is trained", () => {
  assert.equal(isPersonaTrained({ trainingStatus: "READY", status: "READY" }), true);
});

test("personas that are untrained, queued, training or errored are not trained", () => {
  for (const trainingStatus of ["UNTRAINED", "PENDING", "TRAINING", "ERROR"]) {
    assert.equal(isPersonaTrained({ trainingStatus, status: "READY" }), false, trainingStatus);
  }
});

test("legacy personas without a training status fall back to the persona status", () => {
  assert.equal(isPersonaTrained({ trainingStatus: "", status: "READY" }), true);
  assert.equal(isPersonaTrained({ status: "READY" }), true);
  assert.equal(isPersonaTrained({ trainingStatus: "", status: "CREATED" }), false);
  assert.equal(isPersonaTrained({}), false);
});
