import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("API: регистрация, права, серверные цены, заказ и сохранение после перезапуска", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "stranica-"));
  let child,
    url,
    cookie = "";
  async function start() {
    child = spawn(process.execPath, ["backend/src/server.js"], {
      env: {
        ...process.env,
        PORT: "0",
        SHOP_DB: path.join(temp, "shop.sqlite3"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    url = await new Promise((resolve, reject) => {
      let output = "";
      child.stdout.on("data", (d) => {
        output += d;
        const m = output.match(/http:\/\/127\.0\.0\.1:\d+/);
        if (m) resolve(m[0]);
      });
      child.once("error", reject);
      child.once("exit", (code) => reject(new Error("Server exited: " + code)));
    });
  }
  async function stop() {
    if (child.exitCode !== null) return;
    await new Promise((resolve) => {
      child.once("exit", resolve);
      child.kill();
    });
  }
  async function request(route, body) {
    const r = await fetch(url + "/api" + route, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", Cookie: cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (r.headers.has("set-cookie"))
      cookie = r.headers.get("set-cookie").split(";")[0];
    return { status: r.status, ...(await r.json()) };
  }
  try {
    await start();
    const catalog = await fetch(url + "/api/books").then((r) => r.json());
    assert.equal(catalog.length, 12);
    assert.equal(catalog.filter((b) => b.hasText).length, 4);
    const full = await request("/books/1/content");
    assert.equal(full.chapters.length, 41);
    assert.match(full.chapters[0].paragraphs[0], /^В начале июля/);
    assert.equal((await request("/books/2/content")).status, 404);
    assert.equal((await request("/library", { id: 9 })).status, 401);
    assert.equal((await request("/orders", { items: [1] })).status, 401);
    assert.equal(
      (
        await request("/register", {
          email: "test@example.com",
          password: "test12345",
          name: "Читатель",
        })
      ).status,
      200,
    );
    assert.equal((await request("/wish", { id: 1 })).status, 200);
    assert.equal(
      (await request("/progress", { id: 1, progress: 3 })).status,
      403,
    );
    const result = await request("/orders", {
      items: [1],
      promo: "WELCOME",
      usePts: true,
      price: 0,
    });
    assert.equal(result.status, 200);
    assert.equal(result.order.t, 149);
    assert.equal((await request("/orders", { items: [1] })).status, 409);
    assert.equal(
      (await request("/orders", { items: [2], promo: "WELCOME" })).status,
      400,
    );
    assert.equal((await request("/orders", { items: [2, 2] })).status, 400);
    assert.equal((await request("/orders", { items: [999] })).status, 400);
    assert.equal(
      (await request("/progress", { id: 1, progress: 5 })).status,
      200,
    );
    assert.equal(
      (await request("/reviews", { id: 1, s: 5, t: "Отличная книга" })).status,
      200,
    );
    assert.equal(
      (await request("/reviews", { id: 1, s: 5, t: "Повтор" })).status,
      409,
    );
    await stop();
    await start();
    let state = await request("/state");
    assert.deepEqual(state.user.lib, [1]);
    assert.equal(state.user.prog["1"], 5);
    assert.equal(state.user.orders.length, 1);
    assert.deepEqual(state.user.wish, []);
    assert.equal(state.user.password, undefined);
    assert.equal((await request("/logout", {})).status, 200);
    assert.equal((await request("/state")).me, null);
    assert.equal(
      (
        await request("/login", {
          email: "test@example.com",
          password: "incorrect",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("/login", {
          email: "test@example.com",
          password: "test12345",
        })
      ).status,
      200,
    );
    assert.equal(
      (await request("/subscribe", { email: "test@example.com" })).promo,
      "NEWS7",
    );
    assert.equal((await request("/library", { id: 9 })).status, 200);
    assert.equal(
      (await request("/progress", { id: 9, progress: 7 })).status,
      200,
    );
    assert.equal(
      (await request("/progress", { id: 9, progress: 8 })).status,
      400,
    );
    assert.equal((await request("/library", { id: 2 })).status, 404);
    state = await request("/state");
    assert.equal(state.user.orders.length, 1);
    assert.ok(state.user.lib.includes(9));
    const forbidden = await fetch(url + "/api/orders", {
      method: "POST",
      headers: {
        Origin: "https://example.org",
        "Content-Type": "application/json",
      },
      body: "{}",
    });
    assert.equal(forbidden.status, 403);
    const privateFile = await fetch(url + "/backend/data/shop.sqlite3");
    assert.equal(privateFile.status, 404);
    const html = await fetch(url + "/").then((r) => r.text());
    assert.match(html, /assets\/index-/);
  } finally {
    if (child) await stop();
    await rm(temp, { recursive: true, force: true });
  }
});
