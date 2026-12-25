import { test } from "node:test";
import assert from "node:assert/strict";
import { UPLOAD_KEY_HEADER, uploadAllowed } from "../lib/upload-key.ts";

test("sin secreto UPLOAD_KEY, la carga queda deshabilitada", () => {
  assert.equal(uploadAllowed("cualquiera", undefined), false);
  assert.equal(uploadAllowed("cualquiera", ""), false);
});

test("sin clave, con clave distinta o de otro largo, se rechaza", () => {
  assert.equal(uploadAllowed(null, "equipo"), false);
  assert.equal(uploadAllowed("", "equipo"), false);
  assert.equal(uploadAllowed("equipx", "equipo"), false);
  assert.equal(uploadAllowed("equipo-largo", "equipo"), false);
});

test("clave correcta, se permite; el header es x-upload-key", () => {
  assert.equal(uploadAllowed("equipo", "equipo"), true);
  assert.equal(UPLOAD_KEY_HEADER, "x-upload-key");
});
