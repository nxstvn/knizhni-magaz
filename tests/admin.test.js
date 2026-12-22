import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

test("Админка: доступ, CRUD книг и текстов, архив, промокоды и перезапуск", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "stranica-admin-")),
    env = {
      ...process.env,
      PORT: "0",
      SHOP_DB: path.join(temp, "admin.sqlite3"),
    };
  const cli = spawnSync(
    process.execPath,
    ["backend/scripts/create-admin.js", "admin@example.com"],
    { env: { ...env, ADMIN_PASSWORD: "admin-test-12345" }, encoding: "utf8" },
  );
  assert.equal(cli.status, 0, cli.stderr);
  const promoted = spawnSync(
    process.execPath,
    ["backend/scripts/create-admin.js", "admin@example.com"],
    { env, encoding: "utf8" },
  );
  assert.equal(promoted.status, 0, promoted.stderr);
  let child, url;
  async function start() {
    child = spawn(process.execPath, ["backend/src/server.js"], {
      env,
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
      child.once("exit", (code) => reject(Error("Server exit " + code)));
    });
  }
  async function stop() {
    if (child.exitCode !== null) return;
    await new Promise((resolve) => {
      child.once("exit", resolve);
      child.kill();
    });
  }
  const admin = { cookie: "" },
    reader = { cookie: "" },
    guest = { cookie: "" };
  async function request(client, route, data, method) {
    const res = await fetch(url + "/api" + route, {
      method: method || (data === undefined ? "GET" : "POST"),
      headers: { "Content-Type": "application/json", Cookie: client.cookie },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    if (res.headers.has("set-cookie"))
      client.cookie = res.headers.get("set-cookie").split(";")[0];
    return { status: res.status, data: await res.json() };
  }
  try {
    await start();
    assert.equal((await request(guest, "/admin/books")).status, 401);
    assert.equal(
      (
        await request(reader, "/register", {
          email: "reader@example.com",
          password: "reader12345",
          name: "Читатель",
          role: "admin",
        })
      ).status,
      200,
    );
    assert.equal((await request(reader, "/state")).data.isAdmin, false);
    assert.equal((await request(reader, "/admin/books")).status, 403);
    assert.equal(
      (await request(reader, "/admin/promos", { code: "HACK", percent: 99 }))
        .status,
      403,
    );
    assert.equal(
      (
        await request(admin, "/login", {
          email: "admin@example.com",
          password: "admin-test-12345",
        })
      ).status,
      200,
    );
    assert.equal((await request(admin, "/state")).data.isAdmin, true);
    assert.equal((await request(admin, "/admin/books")).data.length, 12);
    const draft = {
      t: "Новая книга",
      a: "Автор демо",
      g: "Новый жанр",
      p: 123,
      o: 200,
      pg: 42,
      d: "Описание",
      color: "#abcdef",
      coverUrl: "",
      text: "# Первая глава\n\nПервый абзац настоящего текста.\n\n# Вторая глава\n\nВторой абзац.",
      textSource: "Собственный текст",
      textSourceUrl: "https://example.com/book",
      textRights: "Текст автора для демо",
      licenseUrl: "",
    };
    assert.equal(
      (await request(admin, "/admin/books", { ...draft, p: -1 })).status,
      400,
    );
    assert.equal(
      (
        await request(admin, "/admin/books", {
          ...draft,
          coverUrl: "javascript:alert(1)",
        })
      ).status,
      400,
    );
    const created = await request(admin, "/admin/books", draft);
    assert.equal(created.status, 201);
    const id = created.data.id;
    assert.ok(id > 12);
    assert.equal(created.data.chapterCount, 2);
    assert.equal((await request(guest, "/books")).data.length, 13);
    let content = (await request(guest, `/books/${id}/content`)).data;
    assert.equal(content.chapters[1].title, "Вторая глава");
    assert.equal(content.source, "Собственный текст");
    assert.equal((await request(reader, "/library", { id })).status, 200);
    assert.equal(
      (await request(reader, "/progress", { id, progress: 2 })).status,
      200,
    );
    const edit = { ...draft, t: "Книга после изменения", p: 150, o: 200 };
    delete edit.text;
    assert.equal(
      (await request(admin, `/admin/books/${id}`, edit, "PUT")).status,
      200,
    );
    assert.equal(
      (await request(guest, `/books/${id}/content`)).data.chapters.length,
      2,
    );
    assert.equal(
      (await request(admin, `/admin/books/${id}`, undefined, "DELETE")).status,
      200,
    );
    assert.equal(
      (await request(guest, "/books")).data.some((b) => b.id === id),
      false,
    );
    assert.equal((await request(guest, `/books/${id}/content`)).status, 404);
    assert.equal((await request(reader, `/books/${id}/content`)).status, 200);
    assert.equal(
      (await request(reader, "/state")).data.archivedBooks[0].t,
      "Книга после изменения",
    );
    assert.equal(
      (await request(reader, "/orders", { items: [id] })).status,
      400,
    );
    const coupon = {
      code: "DEMO25",
      percent: 25,
      firstOnly: true,
      active: true,
      maxUses: 1,
      minTotal: 100,
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
    };
    assert.equal(
      (await request(admin, "/admin/promos", { ...coupon, percent: 101 }))
        .status,
      400,
    );
    assert.equal((await request(admin, "/admin/promos", coupon)).status, 201);
    assert.equal((await request(admin, "/admin/promos", coupon)).status, 409);
    assert.equal(
      (await request(guest, "/promos/validate", { code: "demo25", items: [2] }))
        .data.percent,
      25,
    );
    const order = await request(reader, "/orders", {
      items: [2],
      promo: "DEMO25",
    });
    assert.equal(order.status, 200);
    assert.equal(order.data.order.t, 224);
    assert.equal(
      (await request(guest, "/promos/validate", { code: "DEMO25", items: [3] }))
        .status,
      400,
    );
    assert.equal(
      (
        await request(admin, "/admin/promos", {
          code: "EXPIRED",
          percent: 10,
          expiresAt: "2000-01-01",
        })
      ).status,
      201,
    );
    assert.equal(
      (
        await request(guest, "/promos/validate", {
          code: "EXPIRED",
          items: [3],
        })
      ).status,
      400,
    );
    assert.equal(
      (
        await request(
          admin,
          "/admin/promos/BOOK10",
          { code: "BOOK10", percent: 20, active: false },
          "PUT",
        )
      ).status,
      200,
    );
    assert.equal(
      (await request(guest, "/promos/validate", { code: "BOOK10", items: [3] }))
        .status,
      400,
    );
    assert.equal(
      (await request(guest, "/state")).data.offers.BOOK10,
      undefined,
    );
    assert.equal(
      (await request(admin, "/admin/promos/EXPIRED", undefined, "DELETE"))
        .status,
      200,
    );
    assert.equal(
      (await request(admin, "/admin/promos/NEWS7", undefined, "DELETE")).status,
      200,
    );
    assert.equal(
      (await request(guest, "/subscribe", { email: "guest@example.com" })).data
        .promo,
      null,
    );
    await stop();
    await start();
    assert.equal(
      (await request(admin, `/admin/books/${id}`)).data.archived,
      true,
    );
    assert.equal(
      (await request(admin, "/admin/promos")).data.find(
        (p) => p.code === "DEMO25",
      ).uses,
      1,
    );
    assert.equal(
      (await request(admin, "/admin/promos")).data.some(
        (p) => p.code === "NEWS7",
      ),
      false,
    );
    assert.equal(
      (await request(admin, `/admin/books/${id}/restore`, {})).status,
      200,
    );
    assert.equal(
      (await request(guest, "/books")).data.some((b) => b.id === id),
      true,
    );
    assert.equal((await request(guest, `/books/${id}/content`)).status, 200);
    assert.equal((await request(reader, "/admin/books")).status, 403);
  } finally {
    if (child) await stop();
    await rm(temp, { recursive: true, force: true });
  }
});
