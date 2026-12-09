#!/usr/bin/env node
/**
 * Pulso — regressão da chave de API demo (valor público no repositório).
 * Fora do modo demo (produção) a chave 'pls_live_demo_helena_2026_pulso' não pode valer,
 * nem num banco novo nem num banco antigo que já tinha a chave. No modo demo ela continua valendo.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { createApp } from "../server/index.mjs";
import { hashSecret, openDatabase } from "../server/db.mjs";
import { seedDatabase } from "../server/seed.mjs";

const DEMO_KEY = "pls_live_demo_helena_2026_pulso";
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pulso-chave-demo-"));
process.env.PULSO_SECRET_KEY_FILE = path.join(tmpDir, ".secret.key");

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  [OK] ${name}`);
  } catch (err) {
    failed++;
    console.error(`  [FAIL] ${name}:`, err);
  }
}

function withEnv(vars, fn) {
  const prev = {};
  for (const [k, v] of Object.entries(vars)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [k, v] of Object.entries(prev)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    });
}

async function startApp(name, { db } = {}) {
  const sub = path.join(tmpDir, name);
  fs.mkdirSync(sub, { recursive: true });
  const { app, db: appDb } = await createApp({
    ...(db ? { db } : { dbPath: path.join(sub, "db.sqlite") }),
    silent: true,
    whatsappDir: path.join(sub, "wa"),
    examesDir: path.join(sub, "exames"),
    midiaDir: path.join(sub, "midia"),
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    db: appDb,
    async get(p) {
      return fetch(base + p, { headers: { Authorization: `Bearer ${DEMO_KEY}` } });
    },
    async post(p, body) {
      return fetch(base + p, {
        method: "POST",
        headers: { Authorization: `Bearer ${DEMO_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    },
    close() {
      server.close();
      try { appDb.close(); } catch {}
    },
  };
}

const PROD = { NODE_ENV: "production", PULSO_DEMO: undefined, PULSO_DISABLE_DEMO_LOGIN: undefined };
const DEMO = { NODE_ENV: undefined, PULSO_DEMO: "1", PULSO_DISABLE_DEMO_LOGIN: undefined };

console.log("\n=== PULSO — CHAVE DE API DEMO ===\n");

try {
  await test("Producao, banco novo: chave demo publica responde 401 em leitura e escrita", () =>
    withEnv(PROD, async () => {
      const s = await startApp("prod-novo");
      try {
        assert.equal((await s.get("/api/v1/patients")).status, 401, "GET /api/v1/patients");
        assert.equal(
          (await s.post("/api/v1/patients", { name: "Invasor", phone: "11999990000" })).status,
          401,
          "POST /api/v1/patients",
        );
        const n = s.db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE key_hash = ?").get(hashSecret(DEMO_KEY)).n;
        assert.equal(n, 0, "chave demo nao pode existir no banco");
      } finally {
        s.close();
      }
    }));

  await test("Producao, banco antigo que ja tinha a chave (ate com outro id): chave e apagada e responde 401", () =>
    withEnv(PROD, async () => {
      const dbPath = path.join(tmpDir, "prod-antigo.sqlite");
      const db = openDatabase(dbPath);
      seedDatabase(db, { withDemoUser: false });
      // Como o seed antigo deixava: chave demo ativa na cli_helena (aqui com id trocado).
      db.prepare(`
        INSERT INTO api_keys (id, clinic_id, name, key_prefix, key_hash, scopes_json, active, created_at)
        VALUES ('key_copia_demo', 'cli_helena', 'Copia', 'pls_live_demo', ?, '["read","write"]', 1, ?)
      `).run(hashSecret(DEMO_KEY), new Date().toISOString());
      const s = await startApp("prod-antigo", { db });
      try {
        assert.equal((await s.get("/api/v1/patients")).status, 401, "GET /api/v1/patients");
        const n = s.db.prepare("SELECT COUNT(*) AS n FROM api_keys WHERE key_hash = ?").get(hashSecret(DEMO_KEY)).n;
        assert.equal(n, 0, "chave demo antiga tem que ser apagada");
      } finally {
        s.close();
      }
    }));

  await test("Modo demo: chave demo continua valendo", () =>
    withEnv(DEMO, async () => {
      const s = await startApp("demo");
      try {
        assert.equal((await s.get("/api/v1/patients")).status, 200, "GET /api/v1/patients");
      } finally {
        s.close();
      }
    }));
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`\nResultado: ${passed} passou, ${failed} falhou.\n`);
if (failed > 0) process.exit(1);
