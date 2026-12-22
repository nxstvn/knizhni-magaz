import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { normalizeReadingChapter } from "../reading-progress.js";
export default function Reader({
  book,
  sample,
  user,
  onSave,
  onLibrary,
  onError,
  busy,
}) {
  const [content, setContent] = useState(null),
    [error, setError] = useState(""),
    [chapter, setChapter] = useState(0),
    [font, setFont] = useState(19);
  const body = useRef(null);
  useEffect(() => {
    let active = true;
    api("/books/" + book.id + "/content")
      .then((data) => {
        if (!active) return;
        setContent(data);
        let local = 0;
        try {
          local = localStorage.getItem("reading:" + book.id);
        } catch {}
        setChapter(
          sample
            ? 0
            : normalizeReadingChapter(
                user?.prog[book.id] ?? local,
                data.chapters.length,
              ),
        );
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [book.id, sample]);
  async function change(index) {
    if (index < 0 || index >= content.chapters.length || busy) return;
    setChapter(index);
    body.current?.scrollTo?.(0, 0);
    try {
      localStorage.setItem("reading:" + book.id, index);
    } catch {}
    if (user?.lib.includes(book.id)) {
      try {
        await onSave(index);
      } catch (e) {
        onError(e.message);
      }
    }
  }
  if (error)
    return (
      <div className="reader-error">
        <h2>Текст пока не добавлен</h2>
        <p>{error}</p>
      </div>
    );
  if (!content) return <div className="spin" aria-label="Загрузка текста" />;
  const current = content.chapters[chapter];
  return (
    <section className="reader">
      <div className="reader-heading">
        <span className="eyebrow">Ваша тихая глава</span>
        <h2>{book.t}</h2>
        <p>
          {book.a} <span>·</span>{" "}
          {sample ? "Ознакомительный фрагмент" : "Полный текст на русском"}
        </p>
      </div>
      <div className="reader-toolbar">
        <label className="chapter-select">
          <Icon name="book" size={17} />
          <select
            aria-label="Оглавление"
            value={chapter}
            disabled={sample}
            onChange={(e) => change(Number(e.target.value))}
          >
            {content.chapters.map((c, i) => (
              <option key={i} value={i}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        <div className="font-buttons">
          <button
            aria-label="Уменьшить шрифт"
            onClick={() => setFont((v) => Math.max(14, v - 1))}
          >
            A−
          </button>
          <button
            aria-label="Увеличить шрифт"
            onClick={() => setFont((v) => Math.min(28, v + 1))}
          >
            A+
          </button>
        </div>
      </div>
      <div className="rd" ref={body} style={{ "--fs": font + "px" }}>
        <h3>{current.title}</h3>
        {current.paragraphs.map((p, i) => (
          <p key={i}>{p}</p>
        ))}
      </div>
      <div className="reader-navigation">
        <button
          className="btn g"
          disabled={busy || chapter === 0 || sample}
          onClick={() => change(chapter - 1)}
        >
          ← Назад
        </button>
        <span>
          {chapter + 1} / {content.chapters.length}
        </span>
        {sample ? (
          <button
            className="btn"
            onClick={() => {
              setChapter(0);
              onLibrary(true);
            }}
          >
            Читать полностью
          </button>
        ) : chapter < content.chapters.length - 1 ? (
          <button
            className="btn"
            disabled={busy}
            onClick={() => change(chapter + 1)}
          >
            Дальше →
          </button>
        ) : (
          <button
            className="btn"
            disabled={busy}
            onClick={async () => {
              try {
                if (user?.lib.includes(book.id))
                  await onSave(content.chapters.length);
                localStorage.setItem(
                  "reading:" + book.id,
                  content.chapters.length - 1,
                );
                onError("Книга прочитана. До следующей истории!");
              } catch (e) {
                onError(e.message);
              }
            }}
          >
            Завершить ✓
          </button>
        )}
      </div>
      <div className="reader-source">
        <div>
          <a href={content.sourceUrl} target="_blank" rel="noreferrer">
            Источник: {content.source} ↗
          </a>
          <small>
            <span title={content.rights}>Источник и условия использования</span>
            {content.licenseUrl && (
              <>
                {" "}
                ·{" "}
                <a href={content.licenseUrl} target="_blank" rel="noreferrer">
                  Лицензия
                </a>
              </>
            )}
          </small>
          {content.rights && (
            <details className="reader-rights">
              <summary>Подробнее об условиях</summary>
              <p>{content.rights}</p>
            </details>
          )}
        </div>
        {!user?.lib.includes(book.id) && (
          <button
            className="nb"
            disabled={busy}
            onClick={() => onLibrary(false)}
          >
            + В мою библиотеку
          </button>
        )}
      </div>
    </section>
  );
}
