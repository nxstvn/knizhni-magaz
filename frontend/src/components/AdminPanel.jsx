import React, { useEffect, useState } from "react";
import { api, money } from "../api.js";
import { Cover } from "./BookCard.jsx";
import Icon from "./Icon.jsx";

const emptyBook = {
  t: "",
  a: "",
  g: "Классика",
  p: 0,
  o: 0,
  pg: 0,
  d: "",
  coverUrl: "",
  color: "#dce5d2",
  text: "",
  textSource: "",
  textSourceUrl: "",
  textRights: "",
  licenseUrl: "",
  custom: true,
};
const emptyPromo = {
  code: "",
  percent: 10,
  active: true,
  firstOnly: false,
  expiresAt: "",
  maxUses: "",
  minTotal: 0,
};
export default function AdminPanel({ onChanged }) {
  const [stats, setStats] = useState(null),
    [books, setBooks] = useState([]),
    [promos, setPromos] = useState([]),
    [tab, setTab] = useState("books");
  const [query, setQuery] = useState(""),
    [archived, setArchived] = useState(false),
    [book, setBook] = useState(null),
    [promo, setPromo] = useState(null),
    [textDirty, setTextDirty] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [confirm, setConfirm] = useState("");
  async function load() {
    const [s, b, p] = await Promise.all([
      api("/admin/dashboard"),
      api("/admin/books"),
      api("/admin/promos"),
    ]);
    setStats(s);
    setBooks(b);
    setPromos(p);
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function run(fn) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn();
      await load();
      await onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  const changeBook = (key, value) => {
    setBook((v) => ({
      ...v,
      [key]: value,
      ...(["t", "a", "color"].includes(key) ? { custom: true } : {}),
    }));
    if (
      ["textSource", "textSourceUrl", "textRights", "licenseUrl"].includes(key)
    )
      setTextDirty(true);
  };
  const changePromo = (key, value) => setPromo((v) => ({ ...v, [key]: value }));
  const field = (label, key, options = {}) => (
    <label className={options.wide ? "field-wide" : ""}>
      <span>{label}</span>
      <input
        aria-label={label}
        value={book[key]}
        onChange={(e) => changeBook(key, e.target.value)}
        {...options}
        wide={undefined}
      />
    </label>
  );
  async function saveBook(e) {
    e.preventDefault();
    await run(async () => {
      const data = { ...book };
      if (book.id && !textDirty) delete data.text;
      await api(
        book.id ? "/admin/books/" + book.id : "/admin/books",
        data,
        book.id ? "PUT" : "POST",
      );
      setBook(null);
      setMessage("Книга сохранена");
    });
  }
  async function savePromo(e) {
    e.preventDefault();
    await run(async () => {
      const data = {
        ...promo,
        expiresAt: promo.expiresAt
          ? new Date(promo.expiresAt).toISOString()
          : null,
      };
      await api(
        promo.originalCode
          ? "/admin/promos/" + encodeURIComponent(promo.originalCode)
          : "/admin/promos",
        data,
        promo.originalCode ? "PUT" : "POST",
      );
      setPromo(null);
      setMessage("Промокод сохранён");
    });
  }
  const shown = books.filter(
    (b) =>
      (archived || !b.archived) &&
      (b.t + " " + b.a).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section className="admin-panel">
      <div className="admin-heading">
        <div>
          <span className="eyebrow">Управление магазином</span>
          <h2>Админка</h2>
          <p className="mu">Книги, тексты и предложения для ваших читателей.</p>
        </div>
        <span className="admin-role">
          <Icon name="user" size={15} />
          Администратор
        </span>
      </div>
      {stats && (
        <div className="admin-stats">
          {[
            ["На витрине", stats.activeBooks],
            ["Читателей", stats.users],
            ["Заказов", stats.orders],
            ["Активных промокодов", stats.promos],
          ].map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{value}</b>
            </div>
          ))}
        </div>
      )}
      <div className="admin-tabs">
        <button
          className={tab === "books" ? "on" : ""}
          onClick={() => {
            setTab("books");
            setPromo(null);
            setConfirm("");
          }}
        >
          Книги
        </button>
        <button
          className={tab === "promos" ? "on" : ""}
          onClick={() => {
            setTab("promos");
            setBook(null);
            setConfirm("");
          }}
        >
          Промокоды
        </button>
      </div>
      {error && (
        <div className="admin-message error" role="alert">
          {error}
        </div>
      )}
      {message && (
        <div className="admin-message" role="status">
          {message}
        </div>
      )}
      {tab === "books" && (
        <>
          {book ? (
            <form className="admin-editor box" onSubmit={saveBook}>
              <div className="admin-editor-head">
                <h3>{book.id ? "Редактировать книгу" : "Новая книга"}</h3>
                <button
                  type="button"
                  className="nb"
                  disabled={busy}
                  onClick={() => setBook(null)}
                >
                  ← К списку
                </button>
              </div>
              <div className="admin-book-fields">
                <div className="admin-fields">
                  {field("Название", "t", { required: true, maxLength: 160 })}
                  {field("Автор", "a", { required: true, maxLength: 120 })}
                  {field("Жанр", "g", {
                    required: true,
                    maxLength: 60,
                    list: "admin-genres",
                  })}
                  <datalist id="admin-genres">
                    {[
                      "Классика",
                      "Детектив",
                      "Фантастика",
                      "Приключения",
                      "Романтика",
                    ].map((g) => (
                      <option key={g} value={g} />
                    ))}
                  </datalist>
                  {field("Цена, ₽", "p", {
                    type: "number",
                    min: 0,
                    max: 1000000,
                    required: true,
                  })}
                  {field("Старая цена, ₽ (0 — без скидки)", "o", {
                    type: "number",
                    min: 0,
                    max: 1000000,
                  })}
                  {field("Страниц", "pg", {
                    type: "number",
                    min: 0,
                    max: 100000,
                  })}
                  <label className="field-wide">
                    <span>Описание</span>
                    <textarea
                      aria-label="Описание"
                      value={book.d}
                      maxLength={4000}
                      onChange={(e) => changeBook("d", e.target.value)}
                    />
                  </label>
                  {field("Ссылка на обложку", "coverUrl", {
                    type: "url",
                    placeholder: "https://…",
                    maxLength: 2000,
                  })}
                  {field("Цвет обложки без картинки", "color", {
                    type: "color",
                  })}
                </div>
                <div className="admin-cover-preview">
                  <Cover book={{ ...book, id: book.id || 0 }} />
                  <span>Предпросмотр обложки</span>
                </div>
              </div>
              <details className="admin-text-section" open={!book.id}>
                <summary>
                  <Icon name="book" size={16} />
                  Текст книги и источник {book.hasText ? "· уже добавлен" : ""}
                </summary>
                <p className="mu">
                  Можно вставить текст или загрузить .txt в UTF-8. Заголовок
                  главы: # Название главы. Абзацы разделяйте пустой строкой.
                </p>
                <label className="admin-upload">
                  <span>Загрузить .txt</span>
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    aria-label="Загрузить текст книги"
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      if (!file) return;
                      if (file.size > 5000000) {
                        setError("Файл должен быть не больше 5 МБ");
                        return;
                      }
                      try {
                        changeBook("text", await file.text());
                        setTextDirty(true);
                      } catch {
                        setError("Не удалось прочитать файл");
                      }
                    }}
                  />
                </label>
                <label className="admin-text-input">
                  <span>Текст книги</span>
                  <textarea
                    aria-label="Текст книги"
                    rows={12}
                    value={book.text}
                    maxLength={2500000}
                    onChange={(e) => {
                      changeBook("text", e.target.value);
                      setTextDirty(true);
                    }}
                    placeholder={"# Глава первая\n\nТекст первого абзаца…"}
                  />
                </label>
                <div className="admin-fields">
                  {field("Источник текста", "textSource", {
                    placeholder: "Например, Викитека",
                    maxLength: 150,
                  })}
                  {field("Ссылка на источник", "textSourceUrl", {
                    type: "url",
                    maxLength: 2000,
                  })}
                  {field("Условия использования текста", "textRights", {
                    placeholder: "Например, общественное достояние",
                    maxLength: 2000,
                  })}
                  {field("Ссылка на лицензию (необязательно)", "licenseUrl", {
                    type: "url",
                    maxLength: 2000,
                  })}
                </div>
                <p className="mu">
                  Если очистить текст и сохранить, читалка для этой книги станет
                  недоступна.
                </p>
              </details>
              <div className="admin-editor-actions">
                <button className="btn" disabled={busy}>
                  {busy ? "Сохраняем…" : "Сохранить книгу"}
                </button>
                <button
                  type="button"
                  className="btn g"
                  disabled={busy}
                  onClick={() => setBook(null)}
                >
                  Отмена
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="admin-toolbar">
                <div className="search-field">
                  <Icon name="search" size={17} />
                  <input
                    aria-label="Найти книгу в админке"
                    placeholder="Название или автор"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </div>
                <label className="admin-check">
                  <input
                    type="checkbox"
                    checked={archived}
                    onChange={(e) => setArchived(e.target.checked)}
                  />
                  Показывать снятые
                </label>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setBook({ ...emptyBook });
                    setTextDirty(true);
                    setError("");
                    setMessage("");
                  }}
                >
                  + Добавить книгу
                </button>
              </div>
              <div className="admin-list box">
                {shown.length ? (
                  shown.map((b) => (
                    <div className="admin-book-row" key={b.id}>
                      <Cover book={b} mini />
                      <div className="sp">
                        <b>{b.t}</b>
                        <span>
                          {b.a} · {b.g}
                        </span>
                        <small>
                          {b.archived
                            ? "Снята с продажи"
                            : b.hasText
                              ? "На витрине · полный текст"
                              : "На витрине · без текста"}
                        </small>
                      </div>
                      <span className="admin-price">{money(b.p)}</span>
                      <div className="admin-row-actions">
                        <button
                          className="nb"
                          disabled={busy}
                          onClick={() =>
                            run(async () => {
                              setBook(await api("/admin/books/" + b.id));
                              setTextDirty(false);
                              setConfirm("");
                            })
                          }
                        >
                          Редактировать
                        </button>
                        {b.archived ? (
                          <button
                            className="nb"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await api(
                                  "/admin/books/" + b.id + "/restore",
                                  {},
                                );
                                setMessage("Книга возвращена на витрину");
                              })
                            }
                          >
                            Восстановить
                          </button>
                        ) : confirm === "book:" + b.id ? (
                          <span className="admin-confirm">
                            <span>Снять с витрины?</span>
                            <button
                              className="danger-button"
                              disabled={busy}
                              onClick={() =>
                                run(async () => {
                                  await api(
                                    "/admin/books/" + b.id,
                                    undefined,
                                    "DELETE",
                                  );
                                  setConfirm("");
                                  setMessage(
                                    "Книга снята с продажи. Библиотеки читателей сохранены.",
                                  );
                                })
                              }
                            >
                              Подтвердить
                            </button>
                            <button
                              className="nb"
                              onClick={() => setConfirm("")}
                            >
                              Отмена
                            </button>
                          </span>
                        ) : (
                          <button
                            className="nb danger"
                            disabled={busy}
                            onClick={() => setConfirm("book:" + b.id)}
                          >
                            Убрать книгу
                          </button>
                        )}
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="mu">Книг не найдено.</p>
                )}
              </div>
            </>
          )}
        </>
      )}
      {tab === "promos" && (
        <>
          {promo ? (
            <form className="admin-editor box" onSubmit={savePromo}>
              <div className="admin-editor-head">
                <h3>
                  {promo.originalCode
                    ? "Редактировать промокод"
                    : "Новый промокод"}
                </h3>
                <button
                  type="button"
                  className="nb"
                  disabled={busy}
                  onClick={() => setPromo(null)}
                >
                  ← К списку
                </button>
              </div>
              <div className="admin-fields">
                <label>
                  <span>Промокод</span>
                  <input
                    aria-label="Код промокода"
                    value={promo.code}
                    disabled={!!promo.originalCode}
                    required
                    minLength={3}
                    maxLength={32}
                    pattern="[A-Za-z0-9_-]+"
                    onChange={(e) =>
                      changePromo("code", e.target.value.toUpperCase())
                    }
                  />
                </label>
                <label>
                  <span>Скидка, %</span>
                  <input
                    aria-label="Скидка, %"
                    type="number"
                    min={1}
                    max={100}
                    required
                    value={promo.percent}
                    onChange={(e) => changePromo("percent", e.target.value)}
                  />
                </label>
                <label>
                  <span>Действует до (необязательно)</span>
                  <input
                    aria-label="Действует до"
                    type="datetime-local"
                    value={promo.expiresAt}
                    onChange={(e) => changePromo("expiresAt", e.target.value)}
                  />
                </label>
                <label>
                  <span>Лимит использований (пусто — без лимита)</span>
                  <input
                    aria-label="Лимит использований"
                    type="number"
                    min={1}
                    max={1000000}
                    value={promo.maxUses}
                    onChange={(e) => changePromo("maxUses", e.target.value)}
                  />
                </label>
                <label>
                  <span>Минимальный заказ, ₽</span>
                  <input
                    aria-label="Минимальный заказ, ₽"
                    type="number"
                    min={0}
                    max={1000000}
                    value={promo.minTotal}
                    onChange={(e) => changePromo("minTotal", e.target.value)}
                  />
                </label>
                <div className="admin-promo-checks">
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={promo.active}
                      onChange={(e) => changePromo("active", e.target.checked)}
                    />
                    Промокод активен
                  </label>
                  <label className="admin-check">
                    <input
                      type="checkbox"
                      checked={promo.firstOnly}
                      onChange={(e) =>
                        changePromo("firstOnly", e.target.checked)
                      }
                    />
                    Только первый заказ
                  </label>
                </div>
              </div>
              <div className="admin-editor-actions">
                <button className="btn" disabled={busy}>
                  {busy ? "Сохраняем…" : "Сохранить промокод"}
                </button>
                <button
                  type="button"
                  className="btn g"
                  disabled={busy}
                  onClick={() => setPromo(null)}
                >
                  Отмена
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="admin-toolbar">
                <p className="mu">
                  Скидки проверяются сервером при оформлении заказа.
                </p>
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    setPromo({ ...emptyPromo });
                    setError("");
                    setMessage("");
                  }}
                >
                  + Добавить промокод
                </button>
              </div>
              <div className="admin-promo-grid">
                {promos.map((p) => (
                  <article className="box admin-promo-card" key={p.code}>
                    <div className="admin-promo-title">
                      <b>{p.code}</b>
                      <span>−{p.percent}%</span>
                    </div>
                    <div className="mu">
                      {p.active ? "Включён" : "Отключён"}
                      {p.first_only ? " · Первый заказ" : ""}
                    </div>
                    <p className="mu">
                      Использований: {p.uses}
                      {p.max_uses ? " / " + p.max_uses : ""}
                      <br />
                      От {money(p.min_total)}
                      {p.expires_at && (
                        <>
                          <br />
                          До {new Date(p.expires_at).toLocaleString("ru-RU")}
                        </>
                      )}
                    </p>
                    <div className="admin-row-actions">
                      <button
                        className="nb"
                        disabled={busy}
                        onClick={() => {
                          setPromo({
                            originalCode: p.code,
                            code: p.code,
                            percent: p.percent,
                            active: !!p.active,
                            firstOnly: !!p.first_only,
                            expiresAt: p.expires_at
                              ? new Date(
                                  new Date(p.expires_at).getTime() -
                                    new Date(p.expires_at).getTimezoneOffset() *
                                      60000,
                                )
                                  .toISOString()
                                  .slice(0, 16)
                              : "",
                            maxUses: p.max_uses ?? "",
                            minTotal: p.min_total,
                          });
                          setError("");
                          setMessage("");
                        }}
                      >
                        Изменить
                      </button>
                      <button
                        className="nb"
                        disabled={busy}
                        onClick={() =>
                          run(async () => {
                            await api(
                              "/admin/promos/" + p.code,
                              {
                                code: p.code,
                                percent: p.percent,
                                active: !p.active,
                                firstOnly: !!p.first_only,
                                expiresAt: p.expires_at,
                                maxUses: p.max_uses,
                                minTotal: p.min_total,
                              },
                              "PUT",
                            );
                            setMessage(
                              p.active
                                ? "Промокод отключён"
                                : "Промокод включён",
                            );
                          })
                        }
                      >
                        {p.active ? "Отключить" : "Включить"}
                      </button>
                      {confirm === "promo:" + p.code ? (
                        <span className="admin-confirm">
                          <button
                            className="danger-button"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await api(
                                  "/admin/promos/" + p.code,
                                  undefined,
                                  "DELETE",
                                );
                                setConfirm("");
                                setMessage("Промокод удалён");
                              })
                            }
                          >
                            Удалить навсегда
                          </button>
                          <button className="nb" onClick={() => setConfirm("")}>
                            Отмена
                          </button>
                        </span>
                      ) : (
                        <button
                          className="nb danger"
                          disabled={busy}
                          onClick={() => setConfirm("promo:" + p.code)}
                        >
                          Удалить
                        </button>
                      )}
                    </div>
                  </article>
                ))}
                {!promos.length && <p className="mu">Промокодов пока нет.</p>}
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
