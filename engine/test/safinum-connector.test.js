// Vérifie le connecteur SAFINUM contre une imitation locale de l'API bancaire :
//   • X-Team-Key et X-Trace-Id présents sur CHAQUE appel ;
//   • la confirmation part avec un AUTRE trace_id que la création (règle n°1) ;
//   • les codes d'erreur sont traduits, jamais montrés tels quels.

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createEngine } from "../src/engine.js";
import { createSafinumBackend } from "../src/backend/safinum.js";
import { createMockBackend, BackendError } from "../src/backend/mock.js";
import { handleGatewayTurn } from "../src/gateway.js";

const ERR_HTTP = { INSUFFICIENT_FUNDS: 422, UNKNOWN_BENEFICIARY: 404, LIMIT_EXCEEDED: 422, INVALID_AMOUNT: 422, TX_NOT_PENDING: 409, TX_NOT_FOUND: 404, UNKNOWN_ACCOUNT: 404 };

/** Imitation de https://safinum.cm/api/v1 adossée au faux backend. */
function startFakeApi() {
  const bank = createMockBackend();
  const calls = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, "http://x");
    let raw = "";
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {};
    calls.push({ method: req.method, path: url.pathname, key: req.headers["x-team-key"], trace: req.headers["x-trace-id"], body });
    const reply = (status, data) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.headers["x-team-key"] !== "sbx_test") return reply(401, { error: { code: "UNAUTHORIZED" } });
    const p = url.pathname.replace(/^\/api\/v1\//u, "");
    try {
      let m;
      if ((m = p.match(/^accounts\/(\d+)$/u))) return reply(200, { data: await bank.getAccount(m[1]) });
      if ((m = p.match(/^accounts\/(\d+)\/transactions$/u))) {
        const list = await bank.getHistory(m[1], Number(url.searchParams.get("limit") ?? 10));
        return reply(200, { data: list.map((t) => ({ id: t.id, type: t.kind, amount: t.amount, status: t.status, created_at: t.date, direction: t.direction, counterparty_name: t.counterparty })) });
      }
      if (p === "beneficiaries") return reply(200, { data: await bank.findBeneficiaries({ query: url.searchParams.get("q"), phone: url.searchParams.get("phone") }) });
      if (p === "fees") return reply(200, await bank.quoteFees({ kind: url.searchParams.get("type"), amount: Number(url.searchParams.get("amount")) }));
      if (p === "transactions" && req.method === "POST") return reply(201, { data: await bank.createTransaction({ kind: body.type, ...body }) });
      if ((m = p.match(/^transactions\/([^/]+)\/(update|confirm|cancel)$/u))) {
        const fn = { update: "updateTransaction", confirm: "confirmTransaction", cancel: "cancelTransaction" }[m[2]];
        return reply(200, { data: await bank[fn](m[1], body) });
      }
      return reply(404, { error: { code: "INVALID_REQUEST" } });
    } catch (e) {
      if (e instanceof BackendError) return reply(ERR_HTTP[e.code] ?? 422, { error: { code: e.code, message: e.message } });
      return reply(500, { error: { code: "SERVER_ERROR" } });
    }
  });
  return new Promise((resolve) => server.listen(0, () => resolve({ server, calls, base: `http://127.0.0.1:${server.address().port}/api/v1` })));
}

function payload(base, phone, text, trace, extra = {}) {
  return {
    trace_id: trace,
    team_id: "lingago",
    channel: "mobile",
    session_id: "s-1",
    phone,
    language: null,
    input: { type: "text", text },
    constraints: { max_chars: null, charset: "utf8", mode: "ui_translation", timeout_ms: 10000 },
    bank_api: { base_url: base },
    ...extra
  };
}

test("Connecteur SAFINUM : en-têtes, cycle en attente → confirmation au tour suivant", async () => {
  const { server, calls, base } = await startFakeApi();
  try {
    const engine = createEngine({ backend: createSafinumBackend({ teamKey: "sbx_test" }) });
    const phone = "237690000001";

    let { body } = await handleGatewayTurn(engine, payload(base, phone, "Aika dubu biyar zuwa Ibrahim", "trace-A"));
    assert.equal(body.interpretation.intent, "TRANSFER");
    assert.equal(body.transaction.status, "pending");
    assert.match(body.response.text, /5 050 FCFA/);
    const txId = body.transaction.id;

    ({ body } = await handleGatewayTurn(engine, payload(base, phone, "Ee", "trace-B")));
    assert.equal(body.interpretation.intent, "CONFIRM");
    assert.equal(body.transaction.status, "confirmed");

    // Chaque appel porte la clé ET le trace_id de son tour.
    assert.ok(calls.length >= 4);
    for (const c of calls) {
      assert.equal(c.key, "sbx_test");
      assert.ok(c.trace === "trace-A" || c.trace === "trace-B", `${c.method} ${c.path} sans X-Trace-Id`);
    }
    const create = calls.find((c) => c.method === "POST" && c.path.endsWith("/transactions"));
    const confirm = calls.find((c) => c.path.endsWith(`/transactions/${txId}/confirm`));
    assert.equal(create.trace, "trace-A");
    assert.equal(confirm.trace, "trace-B"); // jamais le même tour que la création
    assert.ok(calls.some((c) => c.path.includes("/fees")), "GET /fees appelé avant la relecture");
  } finally {
    server.close();
  }
});

test("Connecteur SAFINUM : solde insuffisant et bénéficiaire inconnu traduits", async () => {
  const { server, base } = await startFakeApi();
  try {
    const engine = createEngine({ backend: createSafinumBackend({ teamKey: "sbx_test" }) });
    let { body } = await handleGatewayTurn(engine, payload(base, "237690000002", "Envoie 10000 à Ibrahim", "t1", { language: "fr" }));
    assert.match(body.response.text, /Solde insuffisant/);
    assert.doesNotMatch(body.response.text, /INSUFFICIENT_FUNDS/);

    ({ body } = await handleGatewayTurn(engine, payload(base, "237690000001", "Envoie 2000 au 677999999", "t2", { language: "fr" })));
    assert.equal(body.interpretation.intent, "CLARIFICATION_NEEDED");
    assert.doesNotMatch(body.response.text, /UNKNOWN_BENEFICIARY/);
  } finally {
    server.close();
  }
});

test("Connecteur SAFINUM : clé invalide → réponse propre, pas de plantage", async () => {
  const { server, base } = await startFakeApi();
  try {
    const engine = createEngine({ backend: createSafinumBackend({ teamKey: "sbx_mauvaise" }) });
    const { body } = await handleGatewayTurn(engine, payload(base, "237690000001", "Quel est mon solde ?", "t3", { language: "fr" }));
    assert.equal(typeof body.response.text, "string");
    assert.match(body.response.text, /indisponible/);
  } finally {
    server.close();
  }
});
