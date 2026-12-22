import React, { useState, useEffect, useCallback } from "react";
import { api, money } from "./api.js";
import BookCard, { Cover } from "./components/BookCard.jsx";
import Modal from "./components/Modal.jsx";
import Snow from "./components/Snow.jsx";
import Hero from "./components/Hero.jsx";
import Icon from "./components/Icon.jsx";
import Reader from "./components/Reader.jsx";
import AdminPanel from "./components/AdminPanel.jsx";

const genres = [
  "Классика",
  "Детектив",
  "Фантастика",
  "Приключения",
  "Романтика",
];
function local(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
export default function App() {
  const [books, setBooks] = useState([]),
    [state, setState] = useState({ me: null, user: null, rev: {} }),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [view, setView] = useState(
    ["home", "cart", "wish", "acc", "admin"].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : "home",
  );
  const [cart, setCart] = useState(() => {
      const v = local("cart", []);
      return Array.isArray(v) ? v : [];
    }),
    [query, setQuery] = useState(""),
    [genre, setGenre] = useState(""),
    [sort, setSort] = useState("pop");
  const [dialog, setDialog] = useState(null),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [tab, setTab] = useState("lib");
  const [promo, setPromo] = useState(""),
    [promoInput, setPromoInput] = useState(""),
    [usePts, setUsePts] = useState(false),
    [last, setLast] = useState(null);
  const [onlyReadable, setOnlyReadable] = useState(false);
  const [promoDetails, setPromoDetails] = useState(null);
  const availableGenres = [
    ...new Set([
      ...genres,
      ...books.filter((b) => !b.archived).map((b) => b.g),
    ]),
  ];
  const [snow, setSnow] = useState(() =>
    local(
      "snowEnabled",
      !matchMedia("(prefers-reduced-motion: reduce)").matches,
    ),
  );
  const user = state.user,
    bk = (id) => books.find((b) => b.id === id),
    owned = (id) => user?.lib.includes(id);
  const close = useCallback(() => setDialog(null), []);
  const sync = async () => {
    const [s, b] = await Promise.all([api("/state"), api("/books")]);
    setState(s);
    setBooks([...b, ...(s.archivedBooks || [])]);
    setCart((v) =>
      v.filter(
        (id) => b.some((book) => book.id === id) && !s.user?.lib.includes(id),
      ),
    );
    return s;
  };
  const boot = async () => {
    setLoading(true);
    setError("");
    try {
      const [b, s] = await Promise.all([api("/books"), api("/state")]);
      setBooks([...b, ...(s.archivedBooks || [])]);
      setState(s);
      setCart((v) =>
        v.filter(
          (id) => b.some((x) => x.id === id) && !s.user?.lib.includes(id),
        ),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    boot();
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("cart", JSON.stringify(cart));
    } catch {}
  }, [cart]);
  useEffect(() => {
    try {
      localStorage.setItem("snowEnabled", JSON.stringify(snow));
    } catch {}
  }, [snow]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4500);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const changed = () =>
      setView(
        ["home", "cart", "wish", "acc", "admin"].includes(
          location.hash.slice(1),
        )
          ? location.hash.slice(1)
          : "home",
      );
    addEventListener("hashchange", changed);
    return () => removeEventListener("hashchange", changed);
  }, []);
  function go(v) {
    if (busy) return;
    setView(v);
    history.replaceState(null, "", "#" + v);
    scrollTo(0, 0);
  }
  async function action(fn) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setNotice(e.message);
    } finally {
      setBusy(false);
    }
  }
  function add(id) {
    if (!owned(id)) setCart((v) => (v.includes(id) ? v : [...v, id]));
    close();
    setNotice("Книга добавлена в корзину");
  }
  function login(after = "acc") {
    setDialog({ type: "auth", signup: false, after });
  }
  const subtotal = cart.reduce((s, id) => s + (bk(id)?.p || 0), 0),
    discount = Math.round(
      subtotal *
        (promo &&
        promoDetails &&
        !(promoDetails.firstOnly && user?.orders.length) &&
        subtotal >= (promoDetails.minTotal || 0) &&
        (!promoDetails.expiresAt ||
          Date.now() <= Date.parse(promoDetails.expiresAt))
          ? promoDetails.percent / 100
          : 0),
    );
  const points =
      usePts && user
        ? Math.min(user.pts, Math.floor((subtotal - discount) * 0.3))
        : 0,
    total = subtotal - discount - points;
  const grid = (list) => (
    <div className="grid">
      {list.map((book) => (
        <BookCard
          key={book.id}
          book={book}
          owned={owned(book.id)}
          inCart={cart.includes(book.id)}
          wished={user?.wish.includes(book.id)}
          onAdd={add}
          onWish={(id) =>
            user
              ? action(async () => {
                  await api("/wish", { id });
                  await sync();
                })
              : login()
          }
          onOpen={(book) => setDialog({ type: "book", book })}
        />
      ))}
    </div>
  );
  let list = books.filter(
    (b) =>
      !b.archived &&
      (!genre || b.g === genre) &&
      (!onlyReadable || b.hasText) &&
      (b.t + " " + b.a).toLowerCase().includes(query.trim().toLowerCase()),
  );
  list.sort(
    {
      pop: (a, b) => b.n - a.n,
      rt: (a, b) => b.r - a.r,
      pa: (a, b) => a.p - b.p,
      pd: (a, b) => b.p - a.p,
    }[sort],
  );
  const days = Math.ceil(
    (new Date(new Date().getFullYear() + 1, 0, 1) - new Date()) / 864e5,
  );
  function reader(book, sample = false) {
    setDialog({
      type: "reader",
      book,
      sample,
      ch: sample ? 0 : Math.min(user?.prog[book.id] || 0, 4),
      fs: 18,
    });
  }
  async function submitAuth(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    await action(async () => {
      await api(dialog.signup ? "/register" : "/login", data);
      const s = await sync();
      setCart((v) => v.filter((id) => !s.user.lib.includes(id)));
      const next = dialog.after;
      close();
      setView(next);
      history.replaceState(null, "", "#" + next);
    });
  }
  const totals = (
    <>
      <div className="tot">
        <span>Товары</span>
        <span>{money(subtotal)}</span>
      </div>
      {discount > 0 && (
        <div className="tot">
          <span>Скидка</span>
          <span>−{money(discount)}</span>
        </div>
      )}
      {points > 0 && (
        <div className="tot">
          <span>Бонусы</span>
          <span>−{money(points)}</span>
        </div>
      )}
      <div className="tot b">
        <span>Итого</span>
        <span>{money(total)}</span>
      </div>
    </>
  );
  return (
    <>
      <div className="ny lab">
        <div className="w">
          <span>До Нового года — {days} дн.</span>
          <span>Зимний сезон 2026/27</span>
        </div>
      </div>
      <header>
        <nav className="w nav">
          <button className="logo" onClick={() => go("home")}>
            <span className="logo-mark">
              <Icon name="book" size={22} />
            </span>
            Страница<span className="logo-dot">.</span>
          </button>
          {[
            ["home", "Каталог"],
            ["wish", "Избранное"],
            ["cart", "Корзина"],
            ["acc", user?.name || "Войти"],
            ...(state.isAdmin ? [["admin", "Админка"]] : []),
          ].map(([v, title]) => (
            <button
              key={v}
              className={"nb " + (view === v ? "on" : "")}
              onClick={() => go(v)}
            >
              {v !== "home" && (
                <Icon
                  name={v === "wish" ? "heart" : v === "cart" ? "bag" : "user"}
                  size={18}
                />
              )}
              <span>{title}</span>
              <sup>
                {v === "cart"
                  ? cart.length || ""
                  : v === "wish"
                    ? user?.wish.length || ""
                    : ""}
              </sup>
            </button>
          ))}
        </nav>
      </header>
      <main className="w">
        {loading ? (
          <div className="spin" aria-label="Загрузка" />
        ) : error ? (
          <div className="box">
            <h2>Не удалось подключиться</h2>
            <p>{error}</p>
            <button className="btn" onClick={boot}>
              Повторить
            </button>
          </div>
        ) : (
          <>
            {view === "home" && (
              <>
                <Hero
                  books={books.filter((b) => !b.archived)}
                  onOpen={(book) => setDialog({ type: "book", book })}
                  onCatalog={() =>
                    document
                      .getElementById("cat")
                      .scrollIntoView({ behavior: "smooth" })
                  }
                />
                <section className="perks">
                  {[
                    ["01 · Бонусы", "5% с каждой покупки", "1 бонус = 1 ₽"],
                    state.offers?.BOOK10
                      ? [
                          "02 · BOOK10",
                          `Скидка ${state.offers.BOOK10.percent}% на заказ`,
                          "Промокод вводится в корзине",
                        ]
                      : [
                          "02 · Библиотека",
                          "Любимые книги рядом",
                          "Читайте в удобное время",
                        ],
                    state.offers?.WELCOME
                      ? [
                          "03 · WELCOME",
                          `${state.offers.WELCOME.percent}% на первый заказ`,
                          "Для новых читателей",
                        ]
                      : [
                          "03 · Чтение",
                          "Своя тихая глава",
                          "Полные тексты из Викитеки",
                        ],
                  ].map(([n, t, d]) => (
                    <div key={n}>
                      <span className="lab">{n}</span>
                      <b>{t}</b>
                      <span className="mu">{d}</span>
                    </div>
                  ))}
                </section>
                <div className="head" id="cat">
                  <div>
                    <span className="eyebrow">Ваша следующая история</span>
                    <h2>Книжная полка</h2>
                  </div>
                  <span className="mu">Книг: {list.length}</span>
                </div>
                <div className="bar">
                  <div className="search-field">
                    <Icon name="search" />
                    <input
                      type="search"
                      aria-label="Поиск"
                      placeholder="Поиск по названию или автору"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                  <select
                    aria-label="Сортировка"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    {[
                      ["pop", "Сначала популярные"],
                      ["rt", "По рейтингу"],
                      ["pa", "Сначала дешевле"],
                      ["pd", "Сначала дороже"],
                    ].map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="chips">
                  <button
                    className={
                      "chip readable-chip " + (onlyReadable ? "on" : "")
                    }
                    onClick={() => setOnlyReadable((v) => !v)}
                  >
                    <Icon name="book" size={13} />
                    Читать бесплатно ·{" "}
                    {books.filter((b) => b.hasText && !b.archived).length}
                  </button>
                  {["", ...availableGenres].map((g) => (
                    <button
                      className={"chip " + (g === genre ? "on" : "")}
                      key={g}
                      onClick={() => setGenre(g)}
                    >
                      {g || "Все жанры"}
                    </button>
                  ))}
                </div>
                {list.length ? (
                  grid(list)
                ) : (
                  <p>Ничего не найдено. Попробуйте другое название или жанр.</p>
                )}
                <div className="recommendation-head">
                  <span className="eyebrow">Осталось только выбрать</span>
                  <h2>С чего начнём?</h2>
                  <p className="mu">
                    Истории, которые остаются с вами надолго.
                  </p>
                </div>
                {grid(
                  books
                    .filter(
                      (b) =>
                        !b.archived &&
                        b.hasText &&
                        !cart.includes(b.id) &&
                        !owned(b.id),
                    )
                    .sort((a, b) => b.r - a.r)
                    .slice(0, 4),
                )}
              </>
            )}
            {view === "wish" && (
              <>
                <h2>Избранное</h2>
                {!user ? (
                  <>
                    <p>Войдите, чтобы сохранять книги.</p>
                    <button className="btn" onClick={() => login("wish")}>
                      Войти
                    </button>
                  </>
                ) : user.wish.length ? (
                  grid(
                    books.filter(
                      (b) => !b.archived && user.wish.includes(b.id),
                    ),
                  )
                ) : (
                  <p>Пока пусто. Отмечайте книги ♡ в каталоге.</p>
                )}
              </>
            )}
            {view === "cart" && (
              <>
                <h2>Корзина</h2>
                {!cart.length ? (
                  <>
                    <p>Корзина пуста.</p>
                    <button className="btn" onClick={() => go("home")}>
                      В каталог
                    </button>
                  </>
                ) : (
                  <>
                    <div className="box">
                      {cart.map((id) => {
                        const b = bk(id);
                        return (
                          b && (
                            <div className="row" key={id}>
                              <Cover book={b} mini />
                              <div className="sp">
                                <b>{b.t}</b>
                                <div className="mu">{b.a}</div>
                              </div>
                              <b>{money(b.p)}</b>
                              <button
                                className="nb"
                                onClick={() =>
                                  setCart((v) => v.filter((i) => i !== id))
                                }
                              >
                                Удалить
                              </button>
                            </div>
                          )
                        );
                      })}
                    </div>
                    <div className="box">
                      <form
                        className="inline-form promo-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const p = promoInput.trim().toUpperCase();
                          action(async () => {
                            const details = await api("/promos/validate", {
                              code: p,
                              items: cart,
                            });
                            setPromo(p);
                            setPromoDetails(details);
                            setNotice("Промокод применён");
                          });
                        }}
                      >
                        <input
                          aria-label="Промокод"
                          placeholder="Промокод"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                        />
                        <button className="btn g" disabled={busy}>
                          Применить
                        </button>
                      </form>
                      {promo && (
                        <p className="mu">
                          Применён: {promo}{" "}
                          <button
                            className="nb"
                            onClick={() => {
                              setPromo("");
                              setPromoDetails(null);
                              setPromoInput("");
                            }}
                          >
                            Сбросить
                          </button>
                        </p>
                      )}
                      {!!user?.pts && (
                        <p>
                          <label>
                            <input
                              type="checkbox"
                              checked={usePts}
                              onChange={(e) => setUsePts(e.target.checked)}
                            />{" "}
                            Списать бонусы (доступно {user.pts}, до 30%)
                          </label>
                        </p>
                      )}
                      {totals}
                      <p className="mu">
                        Будет начислено бонусов: {Math.floor(total * 0.05)}
                      </p>
                      <button
                        className="btn"
                        onClick={() =>
                          user ? go("checkout") : login("checkout")
                        }
                      >
                        Оформить заказ
                      </button>
                    </div>
                  </>
                )}
              </>
            )}
            {view === "checkout" && (
              <>
                <h2>Оформление заказа</h2>
                <div className="box checkout">
                  <div className="lab">Тестовый заказ · без списания денег</div>
                  {totals}
                  <p>
                    Деньги не списываются. Бесплатные тексты можно читать и без
                    заказа — ищите отметку «Полный текст».
                  </p>
                  <button
                    className="btn"
                    disabled={busy || !cart.length}
                    onClick={() =>
                      action(async () => {
                        const result = await api("/orders", {
                          items: cart,
                          promo,
                          usePts,
                        });
                        setLast(result.order);
                        setCart([]);
                        setPromo("");
                        setPromoInput("");
                        setUsePts(false);
                        await sync();
                        setView("done");
                      })
                    }
                  >
                    {busy ? "Оформляем…" : "Подтвердить тестовый заказ"}
                  </button>
                </div>
              </>
            )}
            {view === "done" && last && (
              <div className="box success">
                <div className="lab">С наступающим!</div>
                <h2>Заказ {last.id} оформлен</h2>
                <p>Книги уже в библиотеке. Начислено бонусов: {last.bonus}.</p>
                <button
                  className="btn"
                  onClick={() => {
                    setTab("lib");
                    go("acc");
                  }}
                >
                  Перейти в библиотеку
                </button>
              </div>
            )}
            {view === "acc" && (
              <>
                {!user ? (
                  <>
                    <h2>Личный кабинет</h2>
                    <p>Войдите, чтобы покупать и читать.</p>
                    <button className="btn" onClick={() => login()}>
                      Войти или зарегистрироваться
                    </button>
                  </>
                ) : (
                  <>
                    <h2>Привет, {user.name}!</h2>
                    <div className="box">
                      Бонусный счёт: <b>{user.pts}</b> · Заказов:{" "}
                      {user.orders.length} ·{" "}
                      <button
                        className="nb"
                        disabled={busy}
                        onClick={() =>
                          action(async () => {
                            await api("/logout", {});
                            await sync();
                            setCart([]);
                            setPromo("");
                            setUsePts(false);
                            setView("home");
                          })
                        }
                      >
                        Выйти
                      </button>
                    </div>
                    <div className="tabs">
                      {[
                        ["lib", "Моя библиотека"],
                        ["ord", "Заказы"],
                      ].map(([v, t]) => (
                        <button
                          key={v}
                          className={"nb " + (tab === v ? "on" : "")}
                          onClick={() => setTab(v)}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                    <div className="box">
                      {tab === "lib" ? (
                        user.lib.length ? (
                          user.lib.map((id) => {
                            const b = bk(id),
                              p = user.prog[id] || 0,
                              count = b.chapterCount || 5,
                              percent = Math.min(
                                100,
                                Math.round((p / count) * 100),
                              );
                            return (
                              <div className="row" key={id}>
                                <Cover book={b} mini />
                                <div className="sp">
                                  <b>{b.t}</b>
                                  <div className="mu">{b.a}</div>
                                  <div className="pg">
                                    <div style={{ width: percent + "%" }} />
                                  </div>
                                  <span className="mu">
                                    Прочитано {percent}%
                                  </span>
                                </div>
                                <button
                                  className="btn"
                                  disabled={!b.hasText}
                                  onClick={() => reader(b)}
                                >
                                  {p ? "Продолжить" : "Читать"}
                                </button>
                              </div>
                            );
                          })
                        ) : (
                          <p>Библиотека пуста.</p>
                        )
                      ) : user.orders.length ? (
                        user.orders.map((o) => (
                          <div className="row" key={o.id}>
                            <div className="sp">
                              <b>{o.id}</b> <span className="mu">{o.date}</span>
                              <div className="mu">
                                {o.items.map((i) => bk(i)?.t).join(", ")}
                              </div>
                            </div>
                            <div>
                              <b>{money(o.t)}</b>
                              <div className="mu">+{o.bonus} бонусов</div>
                            </div>
                          </div>
                        ))
                      ) : (
                        <p>Заказов пока нет.</p>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}
        {view === "admin" &&
          !loading &&
          !error &&
          (state.isAdmin ? (
            <AdminPanel onChanged={sync} />
          ) : (
            <div className="box admin-locked">
              <span className="eyebrow">Управление магазином</span>
              <h2>Вход в админку</h2>
              <p className="mu">Для доступа нужен аккаунт администратора.</p>
              {!user ? (
                <button className="btn" onClick={() => login("admin")}>
                  Войти
                </button>
              ) : (
                <p>У вашего аккаунта нет прав администратора.</p>
              )}
            </div>
          ))}
      </main>
      <footer>
        <div className="w">
          <div className="cols">
            <div>
              <div className="lab">Подписка</div>
              <h2>
                {state.offers?.NEWS7
                  ? `Скидка ${state.offers.NEWS7.percent}% в подарок`
                  : "Книжные новости для вас"}
              </h2>
              <form
                className="inline-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const email = new FormData(e.currentTarget).get("email");
                  action(async () => {
                    const result = await api("/subscribe", { email });
                    setNotice(
                      result.promo
                        ? `Готово! Ваш промокод: ${result.promo} (−${result.percent}%)`
                        : "Спасибо! Подписка оформлена.",
                    );
                  });
                }}
              >
                <input
                  name="email"
                  type="email"
                  required
                  placeholder="Ваш e-mail"
                  aria-label="Ваш e-mail"
                />
                <button className="btn" disabled={busy}>
                  Получить
                </button>
              </form>
            </div>
            <div>
              <button className="link" onClick={() => setSnow((v) => !v)}>
                ❄ {snow ? "Выключить" : "Включить"} снег
              </button>
            </div>
          </div>
          <p className="footer-note">
            Страница © 2026 · Демо-магазин без списания денег. Книги с отметкой
            «Полный текст» доступны для чтения. Источники и условия
            использования указаны в читалке.
          </p>
        </div>
      </footer>
      <Snow enabled={snow} />
      {dialog && (
        <Modal onClose={close} wide={dialog.type === "reader"}>
          {dialog.type === "auth" && (
            <>
              <h2>{dialog.signup ? "Регистрация" : "Вход"}</h2>
              <form className="f" onSubmit={submitAuth}>
                {dialog.signup && (
                  <input
                    name="name"
                    aria-label="Имя"
                    placeholder="Имя"
                    required
                    maxLength={60}
                  />
                )}
                <input
                  name="email"
                  aria-label="E-mail"
                  type="email"
                  placeholder="E-mail"
                  required
                  autoComplete="email"
                />
                <input
                  name="password"
                  aria-label="Пароль"
                  type="password"
                  placeholder="Пароль (от 6 символов)"
                  required
                  minLength={6}
                  maxLength={128}
                  autoComplete={
                    dialog.signup ? "new-password" : "current-password"
                  }
                />
                <button className="btn" disabled={busy}>
                  {busy
                    ? "Подождите…"
                    : dialog.signup
                      ? "Создать аккаунт"
                      : "Войти"}
                </button>
                <button
                  type="button"
                  className="nb"
                  onClick={() =>
                    setDialog({ ...dialog, signup: !dialog.signup })
                  }
                >
                  {dialog.signup
                    ? "Уже есть аккаунт? Войти"
                    : "Нет аккаунта? Регистрация"}
                </button>
                {dialog.signup && (
                  <div className="mu">Бонус за регистрацию: 100 ₽ на счёт</div>
                )}
              </form>
            </>
          )}
          {dialog.type === "book" &&
            (() => {
              const b = dialog.book,
                reviews = state.rev[b.id] || [];
              return (
                <>
                  <div className="detail">
                    <Cover book={b} />
                    <div>
                      <div className="lab">
                        {b.g} · {b.pg} стр.
                      </div>
                      <h2>{b.t}</h2>
                      <div>{b.a}</div>
                      <p className="st">★ {b.r}</p>
                      <p>{b.d}</p>
                      <div className="availability">
                        {b.hasText ? (
                          <>
                            <span className="availability-dot" />
                            Полный текст на русском · бесплатно{" "}
                            <a
                              href={b.sourceUrl}
                              target="_blank"
                              rel="noreferrer"
                            >
                              Викитека ↗
                            </a>
                          </>
                        ) : (
                          <>Текст пока не добавлен</>
                        )}
                      </div>
                      <p className="pr">
                        <b>{money(b.p)}</b>
                        {!!b.o && <s>{money(b.o)}</s>}
                      </p>
                      <div className="actions">
                        {b.hasText && (
                          <button
                            className="btn free-read"
                            onClick={() => reader(b)}
                          >
                            Читать бесплатно <Icon name="arrow" size={17} />
                          </button>
                        )}
                        {owned(b.id) ? (
                          <button
                            className="btn"
                            disabled={!b.hasText}
                            onClick={() => reader(b)}
                          >
                            {b.hasText ? "Продолжить" : "Текст скоро"}
                          </button>
                        ) : (
                          <>
                            <button
                              className="btn"
                              disabled={cart.includes(b.id)}
                              onClick={() => add(b.id)}
                            >
                              {cart.includes(b.id) ? "В корзине" : "В корзину"}
                            </button>
                            <button
                              className="btn g"
                              disabled={!b.hasText}
                              onClick={() => reader(b, true)}
                            >
                              Фрагмент
                            </button>
                          </>
                        )}
                        <button
                          className="btn g"
                          disabled={busy}
                          onClick={() =>
                            user
                              ? action(async () => {
                                  await api("/wish", { id: b.id });
                                  await sync();
                                })
                              : login()
                          }
                        >
                          {user?.wish.includes(b.id)
                            ? "♥ В избранном"
                            : "♡ В избранное"}
                        </button>
                      </div>
                    </div>
                  </div>
                  <h3>Отзывы ({reviews.length})</h3>
                  {reviews.map((r, i) => (
                    <div className="row" key={i}>
                      <div>
                        <b>{r.n}</b>{" "}
                        <span className="st">{"★".repeat(r.s)}</span>
                        <div>{r.t}</div>
                      </div>
                    </div>
                  ))}
                  {!reviews.length && (
                    <p className="mu">Текстовых отзывов пока нет.</p>
                  )}
                  {owned(b.id) ? (
                    reviews.some((r) => r.e === state.me) ? (
                      <p>Вы уже оставили отзыв.</p>
                    ) : (
                      <form
                        className="f"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const data = Object.fromEntries(
                            new FormData(e.currentTarget),
                          );
                          action(async () => {
                            await api("/reviews", {
                              id: b.id,
                              s: Number(data.score),
                              t: data.text,
                            });
                            await sync();
                          });
                        }}
                      >
                        <select name="score" aria-label="Оценка">
                          {[5, 4, 3, 2, 1].map((n) => (
                            <option key={n} value={n}>
                              {"★".repeat(n)}
                            </option>
                          ))}
                        </select>
                        <textarea
                          name="text"
                          placeholder="Ваш отзыв"
                          aria-label="Ваш отзыв"
                          required
                          maxLength={2000}
                        />
                        <button className="btn" disabled={busy}>
                          Опубликовать
                        </button>
                      </form>
                    )
                  ) : (
                    <p className="mu">Оставить отзыв можно после покупки.</p>
                  )}
                </>
              );
            })()}
          {dialog.type === "reader" && (
            <Reader
              key={dialog.book.id + ":" + dialog.sample}
              book={dialog.book}
              sample={dialog.sample}
              user={user}
              busy={busy}
              onError={setNotice}
              onSave={async (progress) => {
                await api("/progress", { id: dialog.book.id, progress });
                await sync();
              }}
              onLibrary={(full) => {
                if (full) {
                  setDialog({ ...dialog, sample: false });
                  return;
                }
                if (!user) {
                  login();
                  return;
                }
                action(async () => {
                  await api("/library", { id: dialog.book.id });
                  await sync();
                  setCart((v) => v.filter((id) => id !== dialog.book.id));
                  setNotice("Книга добавлена в вашу библиотеку");
                });
              }}
            />
          )}
        </Modal>
      )}
      {notice && (
        <div id="toast" role="status">
          {notice}
        </div>
      )}
    </>
  );
}
