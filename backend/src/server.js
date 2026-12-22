import express from "express";
import { databasePath } from "./config.js";
import { DatabaseSync } from "node:sqlite";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createManagement } from "./management.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const books = JSON.parse(readFileSync(path.join(root, "catalog.json"), "utf8"));
const texts = new Map();
for (const book of books) {
  const file = path.join(root, "books", book.id + ".json");
  if (existsSync(file)) {
    const text = JSON.parse(readFileSync(file, "utf8"));
    texts.set(book.id, text);
    book.hasText = true;
    book.chapterCount = text.chapters.length;
    book.sourceUrl = text.sourceUrl;
  } else {
    book.hasText = false;
    book.chapterCount = 0;
  }
}
const catalog = new Map(books.map((b) => [b.id, b]));
const dbPath = databasePath;
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,name TEXT NOT NULL,password TEXT NOT NULL,profile TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,email TEXT REFERENCES users(email),expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS reviews(book INTEGER,email TEXT REFERENCES users(email),name TEXT,score INTEGER,text TEXT,PRIMARY KEY(book,email));
CREATE TABLE IF NOT EXISTS subscriptions(email TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT,email TEXT REFERENCES users(email),details TEXT NOT NULL);`);
const get = (sql, ...args) => db.prepare(sql).get(...args);
const run = (sql, ...args) => db.prepare(sql).run(...args);
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const validEmail = (email) =>
  typeof email === "string" &&
  email.length <= 254 &&
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const hash = (password, salt = randomBytes(16).toString("hex")) =>
  salt +
  ":" +
  scryptSync(password, Buffer.from(salt, "hex"), 64).toString("hex");
const management = createManagement({ db, books, catalog, texts, fail });
const attempts = new Map();
const app = express();
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
  });
  next();
});
app.use("/api", (req, res, next) => {
  res.set("Cache-Control", "no-store");
  if (req.method !== "GET" && req.headers.origin) {
    const allowed = process.env.FRONTEND_ORIGIN || "http://127.0.0.1:5173";
    if (
      ![
        `http://${req.headers.host}`,
        `https://${req.headers.host}`,
        allowed,
        "http://localhost:5173",
      ].includes(req.headers.origin)
    )
      return res.status(403).json({ error: "Недопустимый источник запроса" });
  }
  next();
});
app.use("/api/admin", express.json({ limit: "6mb" }));
app.use(express.json({ limit: "16kb" }));
app.use("/api", (req, res, next) => {
  req.token =
    (req.headers.cookie || "")
      .split(";")
      .map((s) => s.trim())
      .find((s) => s.startsWith("session="))
      ?.slice(8) || "";
  req.account = get(
    "SELECT users.* FROM sessions JOIN users USING(email) WHERE token=? AND expires>?",
    req.token,
    Date.now() / 1000,
  );
  req.profile = req.account ? JSON.parse(req.account.profile) : null;
  next();
});
const save = (req) =>
  run(
    "UPDATE users SET profile=? WHERE email=?",
    JSON.stringify(req.profile),
    req.account.email,
  );
const auth = (req, res, next) => {
  if (!req.account) return res.status(401).json({ error: "Войдите в аккаунт" });
  next();
};
management.register(app, auth);
app.get("/api/books", (req, res) => res.json(books.filter((b) => !b.archived)));
app.get("/api/books/:id/content", (req, res) => {
  const text = texts.get(Number(req.params.id));
  if (
    catalog.get(Number(req.params.id))?.archived &&
    !req.profile?.lib.includes(Number(req.params.id)) &&
    !management.isAdmin(req)
  )
    fail("Книга снята с продажи", 404);
  if (!text)
    fail(
      "Для этой книги полный текст ещё не добавлен. Выберите книгу с отметкой «Полный текст».",
      404,
    );
  res.json(text);
});
app.post("/api/library", auth, (req, res) => {
  const id = req.body?.id;
  if (!Number.isInteger(id) || !texts.get(id) || catalog.get(id)?.archived)
    fail("Бесплатный текст не найден", 404);
  if (!req.profile.lib.includes(id)) req.profile.lib.push(id);
  save(req);
  res.json({ ok: true });
});
app.get("/api/state", (req, res) => {
  const rev = {};
  for (const r of db.prepare("SELECT * FROM reviews").all())
    (rev[r.book] ??= []).push({
      e: r.email === req.account?.email ? r.email : null,
      n: r.name,
      s: r.score,
      t: r.text,
    });
  const referenced = new Set(
    req.profile
      ? [
          ...req.profile.lib,
          ...req.profile.wish,
          ...req.profile.orders.flatMap((o) => o.items),
        ]
      : [],
  );
  res.json({
    me: req.account?.email || null,
    user: req.profile,
    rev,
    isAdmin: management.isAdmin(req),
    archivedBooks: books.filter((b) => b.archived && referenced.has(b.id)),
    offers: management.publicOffers(),
  });
});
app.post(["/api/register", "/api/login"], (req, res) => {
  const now = Date.now(),
    key = req.ip,
    list = (attempts.get(key) || []).filter((t) => now - t < 60000);
  if (list.length >= 20) fail("Слишком много попыток. Подождите минуту.", 429);
  attempts.set(key, [...list, now]);
  const { password, name } = req.body || {},
    email = String(req.body?.email || "")
      .trim()
      .toLowerCase();
  if (!validEmail(email)) fail("Введите корректный e-mail");
  if (
    typeof password !== "string" ||
    password.length < 6 ||
    password.length > 128
  )
    fail("Пароль: от 6 до 128 символов");
  const existing = get("SELECT * FROM users WHERE email=?", email);
  if (req.path.endsWith("register")) {
    if (typeof name !== "string" || !name.trim() || name.trim().length > 60)
      fail("Имя: от 1 до 60 символов");
    if (existing) fail("Этот e-mail уже зарегистрирован", 409);
    const profile = {
      name: name.trim(),
      pts: 100,
      lib: [],
      wish: [],
      orders: [],
      prog: {},
    };
    run(
      "INSERT INTO users(email,name,password,profile) VALUES(?,?,?,?)",
      email,
      profile.name,
      hash(password),
      JSON.stringify(profile),
    );
  } else if (
    !existing ||
    !timingSafeEqual(
      Buffer.from(existing.password),
      Buffer.from(hash(password, existing.password.split(":")[0])),
    )
  )
    fail("Неверный e-mail или пароль", 401);
  run("DELETE FROM sessions WHERE expires<? OR token=?", now / 1000, req.token);
  const token = randomBytes(32).toString("base64url");
  run("INSERT INTO sessions VALUES(?,?,?)", token, email, now / 1000 + 604800);
  res
    .cookie("session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.COOKIE_SECURE === "true",
      maxAge: 604800000,
      path: "/",
    })
    .json({ ok: true });
});
app.post("/api/logout", (req, res) => {
  run("DELETE FROM sessions WHERE token=?", req.token);
  res.clearCookie("session", { path: "/" }).json({ ok: true });
});
app.post("/api/subscribe", (req, res) => {
  const email = String(req.body?.email || "")
    .trim()
    .toLowerCase();
  if (!validEmail(email)) fail("Введите корректный e-mail");
  run("INSERT OR IGNORE INTO subscriptions VALUES(?)", email);
  const offer = management.publicOffers().NEWS7;
  res.json({ promo: offer?.code || null, percent: offer?.percent || 0 });
});
app.post(["/api/wish", "/api/progress", "/api/reviews"], auth, (req, res) => {
  const { id, progress, s, t } = req.body || {},
    u = req.profile;
  if (!Number.isInteger(id) || !catalog.has(id)) fail("Книга не найдена", 404);
  if (req.path.endsWith("wish"))
    u.wish.includes(id)
      ? u.wish.splice(u.wish.indexOf(id), 1)
      : u.wish.push(id);
  else {
    if (!u.lib.includes(id)) fail("Сначала приобретите книгу", 403);
    if (req.path.endsWith("progress")) {
      if (
        !Number.isInteger(progress) ||
        progress < 0 ||
        progress > (texts.get(id)?.chapters.length || 5)
      )
        fail("Недопустимый прогресс");
      u.prog[id] = Math.max(u.prog[id] || 0, progress);
    } else {
      if (
        !Number.isInteger(s) ||
        s < 1 ||
        s > 5 ||
        typeof t !== "string" ||
        !t.trim() ||
        t.trim().length > 2000
      )
        fail("Укажите оценку и отзыв до 2000 символов");
      if (
        get(
          "SELECT 1 FROM reviews WHERE book=? AND email=?",
          id,
          req.account.email,
        )
      )
        fail("Отзыв уже опубликован", 409);
      run(
        "INSERT INTO reviews VALUES(?,?,?,?,?)",
        id,
        req.account.email,
        u.name,
        s,
        t.trim(),
      );
    }
  }
  save(req);
  res.json({ ok: true });
});
app.post("/api/orders", auth, (req, res) => {
  const { items, usePts } = req.body || {},
    u = req.profile,
    promo = String(req.body?.promo || "")
      .trim()
      .toUpperCase();
  if (
    !Array.isArray(items) ||
    !items.length ||
    items.length > 100 ||
    items.some(
      (i) => !Number.isInteger(i) || !catalog.has(i) || catalog.get(i).archived,
    ) ||
    new Set(items).size !== items.length
  )
    fail("Некорректный состав заказа");
  if (items.some((i) => u.lib.includes(i)))
    fail("Книга уже есть в библиотеке", 409);
  const s = management.totalFor(items),
    offer = management.resolvePromo(promo, u, s),
    d = Math.round((s * (offer?.percent || 0)) / 100);
  const pts = usePts === true ? Math.min(u.pts, Math.floor((s - d) * 0.3)) : 0,
    t = s - d - pts;
  const order = {
    items,
    s,
    d,
    pts,
    t,
    bonus: Math.floor(t * 0.05),
    promo,
    date: new Date().toLocaleString("ru-RU"),
  };
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = run(
      "INSERT INTO orders(email,details) VALUES(?,?)",
      req.account.email,
      JSON.stringify(order),
    );
    order.id = "№" + (1000 + Number(result.lastInsertRowid));
    u.orders.unshift(order);
    u.lib.push(...items);
    u.wish = u.wish.filter((i) => !items.includes(i));
    u.pts += order.bonus - pts;
    save(req);
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    throw e;
  }
  res.json({ order });
});
app.use("/api", (req, res) => res.status(404).json({ error: "Не найдено" }));
const dist = path.resolve(root, "../frontend/dist");
if (existsSync(dist)) app.use(express.static(dist));
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res
    .status(status)
    .json({ error: status >= 500 ? "Внутренняя ошибка сервера" : err.message });
});
const server = app.listen(
  Number(process.env.PORT || 3001),
  process.env.HOST || "127.0.0.1",
  () => console.log(`API: http://127.0.0.1:${server.address().port}`),
);
for (const signal of ["SIGINT", "SIGTERM"])
  process.on(signal, () =>
    server.close(() => {
      db.close();
      process.exit();
    }),
  );
