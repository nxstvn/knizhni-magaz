import { test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { JSDOM } from "jsdom";
import Reader from "../frontend/src/components/Reader.jsx";

test("Reader: восстановление сохранённой главы не ломает интерфейс", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost:5173",
  });
  for (const key of ["window", "document", "HTMLElement", "localStorage"])
    globalThis[key] = dom.window[key];
  const { render, fireEvent, waitFor, cleanup } =
    await import("@testing-library/react/pure");
  const originalFetch = globalThis.fetch;
  const fixture = {
    source: "Демо",
    sourceUrl: "https://example.com/book",
    rights: "Тестовый текст",
    chapters: [
      { title: "Первая", paragraphs: ["Первый абзац."] },
      { title: "Вторая", paragraphs: ["Второй абзац."] },
      { title: "Третья", paragraphs: ["Третий абзац."] },
    ],
  };
  globalThis.fetch = async () => ({ ok: true, json: async () => fixture });
  try {
    for (const scenario of [
      { name: "Обычный: глава 1 из браузера", stored: "1", expected: 1 },
      {
        name: "Нестандартный: глава 999 после изменения количества глав",
        stored: "999",
        expected: 2,
      },
      {
        name: "Ошибочный: дробная глава 1.5",
        stored: "1.5",
        expected: 0,
        navigate: true,
      },
      {
        name: "Ошибочный: повреждён прогресс профиля",
        stored: "2",
        expected: 0,
        navigate: true,
        user: { lib: [1], prog: { 1: 1.5 } },
      },
      {
        name: "Фрагмент игнорирует сохранённую главу",
        stored: "2",
        expected: 0,
        sample: true,
      },
    ])
      await t.test(scenario.name, async () => {
        localStorage.clear();
        localStorage.setItem("reading:1", scenario.stored);
        const saved = [],
          messages = [],
          library = [];
        try {
          const ui = render(
            <Reader
              book={{ id: 1, t: "Тестовая книга", a: "Автор" }}
              sample={!!scenario.sample}
              user={scenario.user || null}
              busy={false}
              onSave={async (index) => saved.push(index)}
              onError={(message) => messages.push(message)}
              onLibrary={(full) => library.push(full)}
            />,
          );
          await ui.findByText(
            fixture.chapters[scenario.expected].paragraphs[0],
          );
          assert.equal(
            ui.getByLabelText("Оглавление").value,
            String(scenario.expected),
          );
          if (scenario.navigate) {
            fireEvent.click(ui.getByRole("button", { name: "Дальше →" }));
            await ui.findByText("Второй абзац.");
            assert.equal(localStorage.getItem("reading:1"), "1");
            await waitFor(() =>
              assert.deepEqual(saved, scenario.user ? [1] : []),
            );
          }
          if (scenario.sample) {
            assert.equal(ui.getByLabelText("Оглавление").disabled, true);
            fireEvent.click(
              ui.getByRole("button", { name: "Читать полностью" }),
            );
            assert.deepEqual(library, [true]);
            assert.equal(localStorage.getItem("reading:1"), "2");
          }
          assert.deepEqual(messages, []);
        } finally {
          cleanup();
        }
      });
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
