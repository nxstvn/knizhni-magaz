import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { JSDOM } from "jsdom";
import AdminPanel from "../frontend/src/components/AdminPanel.jsx";

test("React-админка: создание книги, загрузка редактора, архив и новый промокод", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost:5173/#admin",
  });
  for (const key of ["window", "document", "HTMLElement", "FormData"])
    globalThis[key] = dom.window[key];
  const { render, fireEvent, waitFor, within, cleanup } =
    await import("@testing-library/react/pure");
  const oldFetch = globalThis.fetch;
  const books = [],
    promos = [],
    calls = [];
  globalThis.fetch = async (url, options = {}) => {
    const body = options.body ? JSON.parse(options.body) : null;
    calls.push({ url, method: options.method, body });
    let result;
    if (url.endsWith("/dashboard"))
      result = {
        activeBooks: books.filter((b) => !b.archived).length,
        users: 1,
        orders: 0,
        promos: promos.length,
      };
    else if (url === "/api/admin/books" && options.method === "POST") {
      result = { ...body, id: 13, hasText: false };
      books.push(result);
    } else if (url === "/api/admin/books") result = books;
    else if (url === "/api/admin/books/13" && options.method === "DELETE") {
      books[0].archived = true;
      result = { ok: true };
    } else if (url === "/api/admin/books/13")
      result = {
        ...books[0],
        text: "",
        textSource: "",
        textSourceUrl: "",
        textRights: "",
        licenseUrl: "",
      };
    else if (url === "/api/admin/promos" && options.method === "POST") {
      promos.push({
        ...body,
        first_only: body.firstOnly,
        active: body.active ? 1 : 0,
        uses: 0,
        min_total: Number(body.minTotal),
        max_uses: null,
      });
      result = { ok: true };
    } else if (url === "/api/admin/promos") result = promos;
    else throw Error("Unexpected " + url);
    return { ok: true, json: async () => structuredClone(result) };
  };
  try {
    const ui = render(<AdminPanel onChanged={async () => {}} />);
    await ui.findByText("Книг не найдено.");
    fireEvent.click(ui.getByRole("button", { name: "+ Добавить книгу" }));
    fireEvent.change(ui.getByLabelText("Название"), {
      target: { value: "История для демо" },
    });
    fireEvent.change(ui.getByLabelText("Автор"), {
      target: { value: "Автор" },
    });
    fireEvent.change(ui.getByLabelText("Цена, ₽"), {
      target: { value: "199" },
    });
    fireEvent.click(ui.getByRole("button", { name: "Сохранить книгу" }));
    await ui.findByText("Книга сохранена");
    assert.ok(
      ui.getByText("История для демо", { selector: ".admin-book-row b" }),
    );
    const create = calls.find(
      (c) => c.url === "/api/admin/books" && c.method === "POST",
    );
    assert.equal(create.body.t, "История для демо");
    assert.equal(create.body.p, "199");
    fireEvent.click(ui.getByRole("button", { name: "Редактировать" }));
    await ui.findByDisplayValue("История для демо");
    fireEvent.click(ui.getByRole("button", { name: "Отмена", exact: true }));
    fireEvent.click(ui.getByRole("button", { name: "Убрать книгу" }));
    fireEvent.click(ui.getByRole("button", { name: "Подтвердить" }));
    await ui.findByText(
      "Книга снята с продажи. Библиотеки читателей сохранены.",
    );
    assert.equal(
      ui.queryByText("История для демо", { selector: ".admin-book-row b" }),
      null,
    );
    fireEvent.click(ui.getByRole("button", { name: "Промокоды", exact: true }));
    fireEvent.click(ui.getByRole("button", { name: "+ Добавить промокод" }));
    fireEvent.change(ui.getByLabelText("Код промокода"), {
      target: { value: "new30" },
    });
    fireEvent.change(ui.getByLabelText("Скидка, %"), {
      target: { value: "30" },
    });
    fireEvent.click(ui.getByLabelText("Только первый заказ"));
    fireEvent.click(ui.getByRole("button", { name: "Сохранить промокод" }));
    await ui.findByText("Промокод сохранён");
    assert.ok(ui.getByText("NEW30"));
    assert.ok(ui.getByText("−30%"));
    assert.equal(
      calls.find((c) => c.url === "/api/admin/promos" && c.method === "POST")
        .body.firstOnly,
      true,
    );
  } finally {
    cleanup();
    globalThis.fetch = oldFetch;
    dom.window.close();
  }
});
