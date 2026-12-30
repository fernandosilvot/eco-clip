import { test } from "node:test";
import assert from "node:assert/strict";
import { isFinal, publicStatus, stepLabel } from "../lib/job-status.ts";

test("publicStatus deja pasar solo los campos del contrato 3", () => {
  assert.deepEqual(
    publicStatus("t-1", { talkId: "otro", status: "RUNNING", step: "transcribe", execution: "arn:secreto", startedAt: "2026-12-25T00:00:00Z" }),
    { talkId: "t-1", status: "RUNNING", step: "transcribe", startedAt: "2026-12-25T00:00:00Z" },
  );
  assert.deepEqual(publicStatus("t-1", { status: "DONE", talkKey: "talks/t-1.json" }), { talkId: "t-1", status: "DONE", talkKey: "talks/t-1.json" });
  assert.deepEqual(publicStatus("t-1", { status: "FAILED", error: "ManifiestoInvalido", cause: "x" }), {
    talkId: "t-1", status: "FAILED", error: "ManifiestoInvalido", cause: "x",
  });
});

test("publicStatus marca UNKNOWN lo que no reconoce", () => {
  assert.equal(publicStatus("t-1", { status: "RARO" }).status, "UNKNOWN");
  assert.equal(publicStatus("t-1", null).status, "UNKNOWN");
  assert.equal(publicStatus("t-1", { status: "RUNNING", step: 3 }).step, undefined);
});

test("stepLabel e isFinal", () => {
  assert.equal(stepLabel("transcribe"), "Transcribiendo el audio");
  assert.equal(stepLabel("otro"), "Paso: otro");
  assert.equal(stepLabel(undefined), "Procesando");
  assert.equal(isFinal("DONE"), true);
  assert.equal(isFinal("FAILED"), true);
  assert.equal(isFinal("RUNNING"), false);
  assert.equal(isFinal("QUEUED"), false);
});

test("publicStatus lee el status.json guardado como texto dentro de texto (pipeline anterior al 27-12)", () => {
  const doble = JSON.stringify({ talkId: "t1", status: "DONE", talkKey: "talks/t1.json" });
  assert.equal(publicStatus("t1", doble).status, "DONE");
  assert.equal(publicStatus("t1", doble).talkKey, "talks/t1.json");
  assert.equal(publicStatus("t1", "no es json").status, "UNKNOWN");
});
