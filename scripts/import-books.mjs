// Import public-domain originals through the public Wikisource API.
// Run manually; the application serves the resulting local JSON files offline.
import { JSDOM } from "jsdom";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "backend/books");
const cache = path.join(root, ".source-cache");
await mkdir(out, { recursive: true });
await mkdir(cache, { recursive: true });
const sources = [
  { id: 1, title: "Преступление и наказание (Достоевский)" },
  { id: 9, title: "Алые паруса (Грин)/1923" },
  { id: 10, title: "Мёртвые души (Гоголь)" },
  { id: 11, title: "Вишнёвый сад (Чехов)" },
];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
async function load(title) {
  const name = path.join(
    cache,
    Buffer.from(title).toString("base64url") + ".json",
  );
  try {
    return JSON.parse(await readFile(name, "utf8"));
  } catch {}
  for (let attempt = 0; attempt < 6; attempt++) {
    await sleep(Math.max(0, 1300 - (Date.now() - last)));
    last = Date.now();
    const url =
      "https://ru.wikisource.org/w/api.php?action=parse&format=json&prop=text|revid&page=" +
      encodeURIComponent(title);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(30000),
      headers: {
        "User-Agent":
          "StranicaDemo/1.0 (public-domain educational reader; local import)",
      },
    });
    if (response.status === 429 || response.status === 503) {
      await sleep((attempt + 1) * 5000);
      continue;
    }
    const text = await response.text();
    let j;
    try {
      j = JSON.parse(text);
    } catch {
      await sleep((attempt + 1) * 5000);
      continue;
    }
    if (j.error) throw Error(title + ": " + j.error.info);
    const result = {
      title: j.parse.title,
      revision: j.parse.revid,
      html: j.parse.text["*"],
    };
    await writeFile(name, JSON.stringify(result));
    return result;
  }
  throw Error("Failed to download " + title);
}
function parse(page) {
  const dom = new JSDOM(page.html),
    doc = dom.window.document;
  const links = [...doc.querySelectorAll("a[href]")]
    .map((a) => {
      try {
        return decodeURIComponent(
          a.getAttribute("href").replace(/^\/wiki\//, ""),
        ).replaceAll("_", " ");
      } catch {
        return "";
      }
    })
    .filter((t) => t.startsWith(page.title + "/") && !t.includes("#"));
  const unique = [...new Set(links)];
  const leaves = unique.filter(
    (t) => !unique.some((other) => other.startsWith(t + "/")),
  );
  doc
    .querySelectorAll(
      "script,style,table,.ws-noexport,.mw-editsection,.noprint,.references,.reflist,#toc,#headertemplate,.licenseContainer,.licensetpl,.printfooter,sup.reference",
    )
    .forEach((el) => el.remove());
  const paragraphs = [...doc.querySelectorAll("p,.rem,.rem2")]
    .map((el) => el.textContent.replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 1 && !t.startsWith("↑"));
  // The 1923 scan marks chapter headings as centered divs, rather than h2.
  const sections = [];
  let current = null;
  if (page.title === "Алые паруса (Грин)/1923") {
    for (const el of doc.querySelectorAll("p,div[style]")) {
      const text = el.textContent.replace(/\s+/g, " ").trim();
      if (el.tagName === "DIV" && /^[IVX]+\.$/.test(text)) {
        if (current) current.paragraphs.push(text);
        else {
          current = { title: text, paragraphs: [] };
          sections.push(current);
        }
      } else if (
        current &&
        el.tagName === "DIV" &&
        el.style.fontSize === "130%" &&
        text.length < 100
      ) {
        if (current.paragraphs.length) {
          current = { title: text, paragraphs: [] };
          sections.push(current);
        } else current.title += " " + text;
      } else if (current && el.tagName === "P" && text.length > 1)
        current.paragraphs.push(text);
    }
  }
  dom.window.close();
  return { leaves, paragraphs, sections };
}
for (const source of sources) {
  const first = await load(source.title),
    parsed = parse(first);
  const pages = parsed.leaves.length ? parsed.leaves : [source.title];
  const chapters = [];
  if (source.id === 11)
    chapters.push({
      title: "Действующие лица",
      paragraphs: parsed.paragraphs,
      sourceUrl:
        "https://ru.wikisource.org/w/index.php?oldid=" + first.revision,
    });
  for (const title of pages) {
    const page = title === source.title ? first : await load(title);
    const content = parse(page);
    if (content.paragraphs.join("").length < 300) {
      // Editions sometimes expose an additional table of contents level.
      for (const child of content.leaves) {
        const sub = await load(child),
          p = parse(sub).paragraphs;
        if (p.join("").length > 300)
          chapters.push({
            title: child.replace(source.title + "/", "").replaceAll("/", " · "),
            paragraphs: p,
            sourceUrl:
              "https://ru.wikisource.org/w/index.php?oldid=" + sub.revision,
          });
      }
    } else if (content.sections.length) {
      chapters.push(
        ...content.sections.map((section) => ({
          ...section,
          sourceUrl:
            "https://ru.wikisource.org/w/index.php?oldid=" + page.revision,
        })),
      );
    } else
      chapters.push({
        title:
          title === source.title
            ? "Текст произведения"
            : title.replace(source.title + "/", "").replaceAll("/", " · "),
        paragraphs: content.paragraphs,
        sourceUrl:
          "https://ru.wikisource.org/w/index.php?oldid=" + page.revision,
      });
    console.log(source.id, title, chapters.length);
  }
  if (!chapters.length) throw Error("Empty book " + source.title);
  const result = {
    id: source.id,
    title: first.title,
    language: "ru",
    author: JSON.parse(
      await readFile(path.join(root, "backend/catalog.json"), "utf8"),
    ).find((b) => b.id === source.id).a,
    modifications:
      "Удалена навигация сайта, разметка и сноски; нормализованы пробелы, сохранены абзацы и порядок глав. Для пьесы сохранены ремарки и действующие лица.",
    source: "Викитека",
    sourceUrl:
      "https://ru.wikisource.org/wiki/" + encodeURIComponent(source.title),
    rights:
      "Оригинальное произведение в общественном достоянии. Источник электронной транскрипции — Викитека; атрибуция и условия CC BY-SA 4.0 сохранены.",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    importedAt: new Date().toISOString(),
    chapters,
  };
  await writeFile(
    path.join(out, source.id + ".json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(
    "SAVED",
    source.id,
    chapters.length,
    chapters.reduce((n, c) => n + c.paragraphs.join("").length, 0),
  );
}
