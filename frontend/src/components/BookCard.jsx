import React, { useEffect, useState } from "react";
import { bookSvg } from "./covers.js";
import { money } from "../api.js";
import Icon from "./Icon.jsx";
export function Cover({ book, mini = false }) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [book.coverUrl]);
  const original = book.id >= 1 && book.id <= 12 && !book.custom;
  return (
    <div className="cv">
      {!!book.o && !mini && (
        <span className="tag">
          −{Math.round(100 - (book.p / book.o) * 100)}%
        </span>
      )}
      {book.coverUrl && !imageFailed ? (
        <img
          className="uploaded-cover"
          src={book.coverUrl}
          alt={"Обложка: " + book.t}
          onError={() => setImageFailed(true)}
          referrerPolicy="no-referrer"
        />
      ) : original ? (
        <div dangerouslySetInnerHTML={{ __html: bookSvg(book, mini) }} />
      ) : (
        <div
          className="generated-cover"
          style={{ "--cover-color": book.color || "#dce5d2" }}
          role="img"
          aria-label={"Обложка: " + (book.t || "Новая книга")}
        >
          <span className="generated-author">{book.a || "Имя автора"}</span>
          <Icon name="book" size={32} />
          <strong>{book.t || "Название книги"}</strong>
          <span className="generated-label">СТРАНИЦА · ЭЛЕКТРОННАЯ КНИГА</span>
        </div>
      )}
    </div>
  );
}
export default function BookCard({
  book,
  owned,
  onOpen,
  onAdd,
  onWish,
  wished,
  inCart,
}) {
  return (
    <article className="card">
      <div className="card-art">
        <button
          className="cover-trigger"
          aria-label={book.t}
          onClick={() => onOpen(book)}
        >
          <Cover book={book} />
        </button>
        <button
          className={"wish-button " + (wished ? "active" : "")}
          aria-label={wished ? "Удалить из избранного" : "В избранное"}
          onClick={() => onWish(book.id)}
        >
          <Icon name="heart" fill={wished ? "currentColor" : "none"} />
        </button>
        {book.hasText && (
          <span className="text-badge">
            <span />
            Полный текст
          </span>
        )}
      </div>
      <div className="card-info">
        <div className="card-genre">
          {book.g}
          <span>{book.r > 0 ? "★ " + book.r : "Новинка"}</span>
        </div>
        <h3>
          <button className="title-trigger" onClick={() => onOpen(book)}>
            {book.t}
          </button>
        </h3>
        <div className="mu by">{book.a}</div>
        <div className="meta">
          <span className="pr">
            <b>{money(book.p)}</b>
            {!!book.o && <s>{money(book.o)}</s>}
          </span>
          {owned ? (
            <button
              className="quick-add owned"
              onClick={() => onOpen(book)}
              aria-label="Открыть купленную книгу"
            >
              <Icon name="book" size={18} />
            </button>
          ) : (
            <button
              className={"quick-add " + (inCart ? "added" : "")}
              disabled={inCart}
              aria-label={inCart ? "В корзине" : "Добавить в корзину"}
              onClick={() => onAdd(book.id)}
            >
              {inCart ? "✓" : <Icon name="bag" size={18} />}
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
