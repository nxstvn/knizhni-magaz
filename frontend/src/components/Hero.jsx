import React from "react";
import { Cover } from "./BookCard.jsx";
import Icon from "./Icon.jsx";
export default function Hero({ books, onOpen, onCatalog }) {
  return (
    <section className="hero">
      <div className="hero-copy">
        <span className="season-pill">
          <span />
          Зимняя коллекция · 2026/27
        </span>
        <h1>
          Хорошая книга.
          <br />
          <em>Ваше время.</em>
        </h1>
        <p>
          Заварите чай, устройтесь поудобнее.
          <br className="desktop-break" /> Ваша следующая любимая история уже
          здесь.
        </p>
        <div className="hero-cta">
          <button className="btn" onClick={onCatalog}>
            Найти свою книгу <Icon name="arrow" />
          </button>
          <span className="hero-caption">
            Истории, к которым
            <br />
            хочется возвращаться
          </span>
        </div>
        <div className="hero-readers">
          <div className="reader-avatars">
            <span>А</span>
            <span>М</span>
            <span>К</span>
          </div>
          <div>
            <span className="hero-stars">★★★★★</span>
            <small>Для тех, кто любит читать</small>
          </div>
        </div>
      </div>
      <div className="hero-art">
        <div className="hero-orbit" />
        <span className="art-caption">МАЛЕНЬКОЕ СЧАСТЬЕ — МЕЖДУ СТРОК</span>
        <div className="book-stack">
          {[11, 9, 1].map((id, i) => {
            const book = books.find((b) => b.id === id);
            return (
              book && (
                <button
                  key={id}
                  className={"hero-book hero-book-" + i}
                  aria-label={"Открыть книгу «" + book.t + "»"}
                  onClick={() => onOpen(book)}
                >
                  <Cover book={book} />
                </button>
              )
            );
          })}
        </div>
        <span className="floating-note">
          <span className="note-icon">
            <Icon name="book" />
          </span>
          <span>
            <b>Целый мир в одной книге</b>
            <small>Откройте первую главу</small>
          </span>
        </span>
        <span className="art-spark art-spark-one">✳</span>
        <span className="art-spark art-spark-two">✧</span>
      </div>
    </section>
  );
}
