import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeReadingChapter } from "../frontend/src/reading-progress.js";

test("Обычный сценарий: корректный сохранённый индекс остаётся прежним", () => {
  assert.equal(normalizeReadingChapter("1", 3), 1);
  assert.equal(normalizeReadingChapter(2, 3), 2);
});
test("Нестандартный сценарий: целое значение вне диапазона ограничивается существующими главами", () => {
  assert.equal(normalizeReadingChapter("999", 3), 2);
  assert.equal(normalizeReadingChapter(-10, 3), 0);
  assert.equal(normalizeReadingChapter(41, 41), 40);
});
test("Ошибочный сценарий: повреждённые значения возвращают первую главу", () => {
  for (const value of [
    "1.5",
    1.5,
    "NaN",
    NaN,
    "Infinity",
    Infinity,
    "сломано",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    assert.equal(normalizeReadingChapter(value, 3), 0, String(value));
  }
});
