import { DatabaseSync } from "node:sqlite";
import { databasePath } from "../src/config.js";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { scryptSync, randomBytes } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

const dbPath = databasePath;
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(
  "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS users(email TEXT PRIMARY KEY,name TEXT NOT NULL,password TEXT NOT NULL,profile TEXT NOT NULL)",
);
if (
  !db
    .prepare("PRAGMA table_info(users)")
    .all()
    .some((c) => c.name === "role")
)
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'reader'");
let muted = false;
const output = new Writable({
  write(chunk, encoding, callback) {
    if (!muted) process.stdout.write(chunk, encoding);
    callback();
  },
});
const rl = createInterface({
  input: process.stdin,
  output,
  terminal: !!process.stdin.isTTY,
});
try {
  const email = String(
    process.argv[2] ||
      process.env.ADMIN_EMAIL ||
      (await rl.question("E-mail администратора: ")),
  )
    .trim()
    .toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
    throw Error("Введите корректный e-mail");
  const existing = db
    .prepare("SELECT email FROM users WHERE email=?")
    .get(email);
  if (existing) {
    db.prepare("UPDATE users SET role='admin' WHERE email=?").run(email);
    console.log(
      "Права администратора выданы: " + email + ". Пароль остался прежним.",
    );
  } else {
    let password = process.env.ADMIN_PASSWORD;
    if (!password) {
      process.stdout.write("Новый пароль (от 10 символов, ввод скрыт): ");
      muted = true;
      password = await rl.question("");
      muted = false;
      process.stdout.write("\n");
    }
    if (password.length < 10 || password.length > 128)
      throw Error("Пароль: от 10 до 128 символов");
    const salt = randomBytes(16).toString("hex"),
      hash =
        salt +
        ":" +
        scryptSync(password, Buffer.from(salt, "hex"), 64).toString("hex");
    const profile = {
      name: "Администратор",
      pts: 100,
      lib: [],
      wish: [],
      orders: [],
      prog: {},
    };
    db.prepare(
      "INSERT INTO users(email,name,password,profile,role) VALUES(?,?,?,?,'admin')",
    ).run(email, profile.name, hash, JSON.stringify(profile));
    console.log("Аккаунт администратора создан: " + email);
  }
  console.log("Войдите на сайте и откройте вкладку «Админка» или /#admin.");
} catch (e) {
  muted = false;
  console.error(e.message);
  process.exitCode = 1;
} finally {
  rl.close();
  db.close();
}
