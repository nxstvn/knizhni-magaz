import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import React from "react";
import { JSDOM } from "jsdom";
import App from "../frontend/src/App.jsx";

test("React: поиск, жанр, карточка, корзина, промокод и форма входа", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost:5173",
  });
  for (const key of [
    "window",
    "document",
    "HTMLElement",
    "localStorage",
    "location",
    "history",
    "FormData",
  ])
    globalThis[key] = dom.window[key];
  globalThis.matchMedia = () => ({ matches: true });
  globalThis.scrollTo = () => {};
  globalThis.addEventListener = dom.window.addEventListener.bind(dom.window);
  globalThis.removeEventListener = dom.window.removeEventListener.bind(
    dom.window,
  );
  globalThis.innerWidth = 1200;
  globalThis.innerHeight = 900;
  globalThis.cancelAnimationFrame = () => {};
  dom.window.HTMLCanvasElement.prototype.getContext = () => ({
    clearRect() {},
  });
  const { render, fireEvent, waitFor, within, cleanup } =
    await import("@testing-library/react/pure");
  const catalog = JSON.parse(readFileSync("backend/catalog.json", "utf8"));
  const texts = new Map(
    [1, 9, 10, 11].map((id) => [
      id,
      JSON.parse(readFileSync("backend/books/" + id + ".json", "utf8")),
    ]),
  );
  catalog.forEach((book) => {
    book.hasText = texts.has(book.id);
    book.chapterCount = texts.get(book.id)?.chapters.length || 0;
  });
  const oldFetch = globalThis.fetch;
  globalThis.fetch = async (url) => ({
    ok: true,
    json: async () =>
      url.endsWith("/promos/validate")
        ? { code: "BOOK10", percent: 10, firstOnly: false }
        : url.endsWith("/content")
          ? texts.get(Number(url.split("/")[3]))
          : url.endsWith("/books")
            ? catalog
            : { me: null, user: null, rev: {} },
  });
  let ui;
  try {
    ui = render(<App />);
    await ui.findByText("Книг: 12");
    fireEvent.click(ui.getByRole("button", { name: "Читать бесплатно · 4" }));
    assert.ok(ui.getByText("Книг: 4"));
    fireEvent.click(ui.getByRole("button", { name: "Читать бесплатно · 4" }));
    fireEvent.change(ui.getByLabelText("Поиск"), {
      target: { value: "Холмса" },
    });
    assert.ok(ui.getByText("Книг: 1"));
    fireEvent.click(ui.getByRole("button", { name: "Романтика", exact: true }));
    assert.ok(ui.getByText("Книг: 0"));
    fireEvent.click(ui.getByRole("button", { name: "Все жанры" }));
    fireEvent.change(ui.getByLabelText("Поиск"), {
      target: { value: "Преступление" },
    });
    fireEvent.click(
      ui.getAllByRole("button", {
        name: "Преступление и наказание",
        exact: true,
      })[0],
    );
    let dialog = within(ui.getByRole("dialog"));
    fireEvent.click(
      dialog.getByRole("button", { name: "В корзину", exact: true }),
    );
    fireEvent.click(ui.getByRole("button", { name: /Корзина/ }));
    assert.ok(ui.getByText("249 ₽", { selector: ".tot.b span" }));
    fireEvent.change(ui.getByLabelText("Промокод"), {
      target: { value: "BOOK10" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Применить" }));
    await ui.findByText("224 ₽");
    fireEvent.click(ui.getByRole("button", { name: "Оформить заказ" }));
    dialog = within(ui.getByRole("dialog"));
    assert.ok(dialog.getByLabelText("E-mail"));
    assert.ok(dialog.getByLabelText("Пароль"));
    fireEvent.click(
      dialog.getByRole("button", { name: "Нет аккаунта? Регистрация" }),
    );
    assert.ok(dialog.getByLabelText("Имя"));
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => assert.equal(ui.queryByRole("dialog"), null));
    assert.deepEqual(JSON.parse(localStorage.getItem("cart")), [1]);
    fireEvent.click(ui.getByRole("button", { name: "Каталог", exact: true }));
    fireEvent.click(
      ui.getAllByRole("button", {
        name: "Преступление и наказание",
        exact: true,
      })[0],
    );
    dialog = within(ui.getByRole("dialog"));
    fireEvent.click(
      dialog.getByRole("button", { name: "Читать бесплатно", exact: false }),
    );
    await ui.findByText(/В начале июля, в чрезвычайно жаркое время/);
    assert.equal(ui.getByLabelText("Оглавление").value, "0");
    fireEvent.click(ui.getByRole("button", { name: "Дальше →" }));
    await waitFor(() =>
      assert.equal(ui.getByLabelText("Оглавление").value, "1"),
    );
    assert.equal(localStorage.getItem("reading:1"), "1");
    assert.equal(ui.queryByText(/Это демонстрационный текст главы/), null);
    assert.match(
      ui.getByRole("link", { name: /Источник: Викитека/ }).href,
      /ru.wikisource.org/,
    );
  } finally {
    cleanup();
    globalThis.fetch = oldFetch;
    dom.window.close();
  }
});
