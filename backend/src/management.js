import { Router } from "express";

export function createManagement({ db, books, catalog, texts, fail }) {
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  if (
    !db
      .prepare("PRAGMA table_info(users)")
      .all()
      .some((c) => c.name === "role")
  )
    db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'reader'");
  db.exec(`CREATE TABLE IF NOT EXISTS catalog_books(id INTEGER PRIMARY KEY AUTOINCREMENT,details TEXT NOT NULL,archived INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS book_texts(id INTEGER PRIMARY KEY REFERENCES catalog_books(id),content TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS promos(code TEXT PRIMARY KEY,percent INTEGER NOT NULL,first_only INTEGER NOT NULL DEFAULT 0,active INTEGER NOT NULL DEFAULT 1,expires_at TEXT,max_uses INTEGER,min_total INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS shop_migrations(name TEXT PRIMARY KEY); PRAGMA busy_timeout=5000;`);
  if (!get("SELECT 1 FROM shop_migrations WHERE name='management-v1'")) {
    db.exec("BEGIN IMMEDIATE");
    try {
      for (const b of books)
        run(
          "INSERT OR IGNORE INTO catalog_books(id,details) VALUES(?,?)",
          b.id,
          JSON.stringify(b),
        );
      for (const [code, percent, first] of [
        ["BOOK10", 10, 0],
        ["WELCOME", 15, 1],
        ["NEWS7", 7, 0],
      ])
        run(
          "INSERT OR IGNORE INTO promos(code,percent,first_only) VALUES(?,?,?)",
          code,
          percent,
          first,
        );
      run("INSERT INTO shop_migrations VALUES('management-v1')");
      db.exec("COMMIT");
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  function refresh() {
    for (const row of db.prepare("SELECT * FROM book_texts").all())
      texts.set(row.id, JSON.parse(row.content));
    const updated = db
      .prepare("SELECT * FROM catalog_books ORDER BY id")
      .all()
      .map((row) => {
        const b = JSON.parse(row.details),
          text = texts.get(row.id);
        return {
          ...b,
          id: row.id,
          archived: !!row.archived,
          hasText: !!text,
          chapterCount: text?.chapters.length || 0,
          sourceUrl: text?.sourceUrl || "",
        };
      });
    books.splice(0, books.length, ...updated);
    catalog.clear();
    for (const b of books) catalog.set(b.id, b);
  }
  refresh();
  function resolvePromo(code, user, total) {
    if (!code) return null;
    const row = get("SELECT * FROM promos WHERE code=?", code);
    if (!row || !row.active) fail("Промокод не найден или отключён");
    if (row.expires_at && Date.now() > Date.parse(row.expires_at))
      fail("Срок действия промокода истёк");
    if (row.first_only && user?.orders.length)
      fail("Промокод действует только на первый заказ");
    if (total < row.min_total)
      fail("Минимальная сумма для промокода: " + row.min_total + " ₽");
    if (
      row.max_uses !== null &&
      get(
        "SELECT COUNT(*) AS n FROM orders WHERE json_extract(details,'$.promo')=?",
        code,
      ).n >= row.max_uses
    )
      fail("Лимит использований промокода исчерпан");
    return {
      code: row.code,
      percent: row.percent,
      firstOnly: !!row.first_only,
      minTotal: row.min_total,
      expiresAt: row.expires_at,
    };
  }
  function totalFor(items) {
    if (
      !Array.isArray(items) ||
      !items.length ||
      items.length > 100 ||
      new Set(items).size !== items.length ||
      items.some(
        (id) =>
          !Number.isInteger(id) || !catalog.has(id) || catalog.get(id).archived,
      )
    )
      fail("В корзине есть недоступная книга. Обновите каталог.");
    return items.reduce((sum, id) => sum + catalog.get(id).p, 0);
  }
  function publicOffers() {
    const result = {};
    for (const code of ["BOOK10", "WELCOME", "NEWS7"]) {
      try {
        const p = resolvePromo(code, null, Number.MAX_SAFE_INTEGER);
        if (p) result[code] = p;
      } catch {}
    }
    return result;
  }
  const isAdmin = (req) => req.account?.role === "admin";
  function register(app, auth) {
    app.post("/api/promos/validate", (req, res) => {
      const code = String(req.body?.code || "")
        .trim()
        .toUpperCase();
      if (!code) fail("Введите промокод");
      res.json(resolvePromo(code, req.profile, totalFor(req.body?.items)));
    });
    const router = Router();
    router.use(auth, (req, res, next) => {
      if (!isAdmin(req))
        return res
          .status(403)
          .json({ error: "Доступ только для администратора" });
      next();
    });
    router.get("/dashboard", (req, res) =>
      res.json({
        books: books.length,
        activeBooks: books.filter((b) => !b.archived).length,
        users: get("SELECT COUNT(*) AS n FROM users").n,
        orders: get("SELECT COUNT(*) AS n FROM orders").n,
        promos: get("SELECT COUNT(*) AS n FROM promos WHERE active=1").n,
      }),
    );
    router.get("/books", (req, res) => res.json(books));
    router.get("/books/:id", (req, res) => {
      const b = catalog.get(Number(req.params.id));
      if (!b) fail("Книга не найдена", 404);
      const text = texts.get(b.id);
      res.json({
        ...b,
        color: b.color || "#dce5d2",
        coverUrl: b.coverUrl || "",
        text:
          text?.chapters
            .map((c) => "# " + c.title + "\n\n" + c.paragraphs.join("\n\n"))
            .join("\n\n") || "",
        textSource: text?.source || "",
        textSourceUrl: text?.sourceUrl || "",
        textRights: text?.rights || "",
        licenseUrl: text?.licenseUrl || "",
      });
    });
    function bookInput(d, current) {
      const title = String(d?.t || "").trim(),
        author = String(d?.a || "").trim(),
        genre = String(d?.g || "").trim(),
        description = String(d?.d || "").trim();
      if (
        !title ||
        title.length > 160 ||
        !author ||
        author.length > 120 ||
        !genre ||
        genre.length > 60 ||
        description.length > 4000
      )
        fail(
          "Укажите название (до 160), автора (до 120), жанр (до 60) и описание (до 4000 символов)",
        );
      const price = Number(d.p),
        old = Number(d.o || 0),
        pages = Number(d.pg || 0);
      if (
        !Number.isSafeInteger(price) ||
        price < 0 ||
        price > 1000000 ||
        !Number.isSafeInteger(old) ||
        old < 0 ||
        old > 1000000 ||
        (old > 0 && old <= price) ||
        !Number.isSafeInteger(pages) ||
        pages < 0 ||
        pages > 100000
      )
        fail("Проверьте цену, старую цену и количество страниц");
      const coverUrl = String(d.coverUrl || "").trim();
      if (coverUrl.length > 2000 || (coverUrl && !validUrl(coverUrl)))
        fail("Укажите полный HTTP(S)-адрес обложки");
      const color = String(d.color || "#dce5d2");
      if (!/^#[\da-f]{6}$/i.test(color)) fail("Неверный цвет обложки");
      const b = {
        ...current,
        t: title,
        a: author,
        g: genre,
        p: price,
        o: old,
        pg: pages,
        d: description,
        coverUrl,
        color,
        r: current?.r || 0,
        n: current?.n || 0,
        custom:
          !current ||
          !!d.custom ||
          !!current.custom ||
          title !== current.t ||
          author !== current.a ||
          color !== (current.color || "#dce5d2"),
      };
      const textChanged = Object.hasOwn(d, "text");
      let content;
      if (textChanged) {
        if (typeof d.text !== "string" || d.text.length > 2500000)
          fail("Текст должен быть не длиннее 2 500 000 символов");
        if (d.text.trim()) {
          const source = String(d.textSource || "").trim(),
            sourceUrl = String(d.textSourceUrl || "").trim(),
            rights = String(d.textRights || "").trim(),
            licenseUrl = String(d.licenseUrl || "").trim();
          if (
            !source ||
            source.length > 150 ||
            !rights ||
            rights.length > 2000 ||
            !validUrl(sourceUrl) ||
            (licenseUrl && !validUrl(licenseUrl))
          )
            fail(
              "Для текста укажите источник, HTTP(S)-ссылку и условия использования",
            );
          const chapters = [];
          let chapter = { title: "Текст произведения", paragraphs: [] };
          for (const block of d.text.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
            const heading = block.match(/^#{1,3}\s+([^\n]+)\n?([\s\S]*)$/);
            if (heading) {
              if (chapter.paragraphs.length) chapters.push(chapter);
              chapter = {
                title: heading[1].trim().slice(0, 180),
                paragraphs: [],
              };
              if (heading[2].trim()) chapter.paragraphs.push(heading[2].trim());
            } else if (block.trim()) chapter.paragraphs.push(block.trim());
          }
          if (chapter.paragraphs.length) chapters.push(chapter);
          if (!chapters.length || chapters.length > 1000)
            fail("Добавьте содержимое книги (до 1000 глав)");
          content = {
            title,
            author,
            language: "ru",
            source,
            sourceUrl,
            rights,
            licenseUrl,
            chapters,
            importedAt: new Date().toISOString(),
          };
        } else content = null;
      }
      return { book: b, textChanged, content };
    }
    function persistBook(d, current) {
      const { book, textChanged, content } = bookInput(d, current);
      db.exec("BEGIN IMMEDIATE");
      let id;
      try {
        if (current) {
          id = current.id;
          run(
            "UPDATE catalog_books SET details=? WHERE id=?",
            JSON.stringify(book),
            id,
          );
        } else
          id = Number(
            run(
              "INSERT INTO catalog_books(details) VALUES(?)",
              JSON.stringify(book),
            ).lastInsertRowid,
          );
        if (textChanged)
          run(
            "INSERT INTO book_texts(id,content) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET content=excluded.content",
            id,
            JSON.stringify(content),
          );
        db.exec("COMMIT");
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
      refresh();
      return catalog.get(id);
    }
    router.post("/books", (req, res) =>
      res.status(201).json(persistBook(req.body)),
    );
    router.put("/books/:id", (req, res) => {
      const current = catalog.get(Number(req.params.id));
      if (!current) fail("Книга не найдена", 404);
      res.json(persistBook(req.body, current));
    });
    router.delete("/books/:id", (req, res) => {
      const id = Number(req.params.id);
      if (!catalog.has(id)) fail("Книга не найдена", 404);
      run("UPDATE catalog_books SET archived=1 WHERE id=?", id);
      refresh();
      res.json({ ok: true });
    });
    router.post("/books/:id/restore", (req, res) => {
      const id = Number(req.params.id);
      if (!catalog.has(id)) fail("Книга не найдена", 404);
      run("UPDATE catalog_books SET archived=0 WHERE id=?", id);
      refresh();
      res.json({ ok: true });
    });
    router.get("/promos", (req, res) =>
      res.json(
        db
          .prepare(
            "SELECT *, (SELECT COUNT(*) FROM orders WHERE json_extract(details,'$.promo')=promos.code) AS uses FROM promos ORDER BY code",
          )
          .all(),
      ),
    );
    function promoInput(d) {
      const code = String(d?.code || "")
          .trim()
          .toUpperCase(),
        percent = Number(d?.percent),
        minTotal = Number(d?.minTotal || 0),
        maxUses =
          d?.maxUses === "" || d?.maxUses == null ? null : Number(d.maxUses);
      if (
        !/^[A-Z0-9_-]{3,32}$/.test(code) ||
        !Number.isInteger(percent) ||
        percent < 1 ||
        percent > 100
      )
        fail("Код: 3–32 латинских буквы, цифры, _ или -. Скидка: 1–100%");
      if (
        !Number.isSafeInteger(minTotal) ||
        minTotal < 0 ||
        minTotal > 1000000 ||
        (maxUses !== null &&
          (!Number.isSafeInteger(maxUses) || maxUses < 1 || maxUses > 1000000))
      )
        fail("Проверьте минимальную сумму и лимит использований");
      let expiresAt = null;
      if (d.expiresAt) {
        const date = new Date(d.expiresAt);
        if (!Number.isFinite(date.getTime())) fail("Неверная дата окончания");
        expiresAt = date.toISOString();
      }
      return [
        code,
        percent,
        d.firstOnly === true ? 1 : 0,
        d.active === false ? 0 : 1,
        expiresAt,
        maxUses,
        minTotal,
      ];
    }
    router.post("/promos", (req, res) => {
      const values = promoInput(req.body);
      if (get("SELECT 1 FROM promos WHERE code=?", values[0]))
        fail("Такой промокод уже существует", 409);
      run(
        "INSERT INTO promos(code,percent,first_only,active,expires_at,max_uses,min_total) VALUES(?,?,?,?,?,?,?)",
        ...values,
      );
      res.status(201).json({ ok: true });
    });
    router.put("/promos/:code", (req, res) => {
      if (!get("SELECT 1 FROM promos WHERE code=?", req.params.code))
        fail("Промокод не найден", 404);
      const values = promoInput({ ...req.body, code: req.params.code });
      run(
        "UPDATE promos SET percent=?,first_only=?,active=?,expires_at=?,max_uses=?,min_total=? WHERE code=?",
        ...values.slice(1),
        values[0],
      );
      res.json({ ok: true });
    });
    router.delete("/promos/:code", (req, res) => {
      if (!run("DELETE FROM promos WHERE code=?", req.params.code).changes)
        fail("Промокод не найден", 404);
      res.json({ ok: true });
    });
    app.use("/api/admin", router);
  }
  return { register, isAdmin, resolvePromo, totalFor, publicOffers };
}
function validUrl(value) {
  try {
    return (
      ["http:", "https:"].includes(new URL(value).protocol) &&
      value.length <= 2000
    );
  } catch {
    return false;
  }
}
