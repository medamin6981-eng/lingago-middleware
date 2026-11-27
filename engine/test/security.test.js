// Audit sécurité : cloisonnement du tunnel public et masquage des numéros.
import { test } from "node:test";
import assert from "node:assert/strict";
import { isAllowed, isFromTunnel, maskPhone } from "../src/security.js";

const tunnel = { "x-forwarded-for": "41.202.1.1", host: "tipper-elliptic-stardust.ngrok-free.dev" };
const local = { host: "localhost:3000" };

test("Tunnel public : la passerelle, la voix et la santé restent joignables", () => {
  for (const p of ["/middleware", "/middleware/e6845832", "/v1/tts", "/v1/tts/health", "/v1/health", "/ivr-audio/0123456789abcdef.mp3"]) {
    assert.equal(isAllowed(p, tunnel, false), true, p);
  }
});

test("Tunnel public : les routes de diagnostic sont bloquées", () => {
  for (const p of ["/", "/playground", "/v1/traces", "/v1/gateway-log", "/v1/ui-strings", "/v1/message", "/v1/sessions/237690000001"]) {
    assert.equal(isAllowed(p, tunnel, false), false, p);
  }
});

test("En local, tout reste accessible (page de démo, traces…) ; EXPOSE_DEBUG rouvre le tunnel", () => {
  assert.equal(isFromTunnel(local), false);
  for (const p of ["/", "/v1/traces", "/v1/message"]) assert.equal(isAllowed(p, local, false), true, p);
  assert.equal(isAllowed("/v1/traces", tunnel, true), true);
});

test("Numéros masqués dans les journaux", () => {
  assert.equal(maskPhone("237659848914"), "2376•••••914");
  assert.equal(maskPhone(undefined), "?");
});
