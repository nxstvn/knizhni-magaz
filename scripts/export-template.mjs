import { cp, mkdir, readdir, stat, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
const stamp = new Date()
  .toISOString()
  .replaceAll(/[-:]/g, "")
  .slice(0, 15)
  .replace("T", "-");
const output = path.resolve(
  process.argv[2] || path.join(root, "exports", "stranica-template-" + stamp),
);
const relative = path.relative(root, output);
if (
  !relative ||
  (!relative.startsWith(".." + path.sep) &&
    relative !== ".." &&
    !path.isAbsolute(relative) &&
    relative.split(path.sep)[0] !== "exports")
)
  throw Error("Choose a new folder outside the source tree or under exports/.");
try {
  await access(output);
  throw Error("Output already exists; choose a different folder: " + output);
} catch (e) {
  if (e.code !== "ENOENT") throw e;
}
const files = [
  ".editorconfig",
  ".gitattributes",
  ".gitignore",
  ".nvmrc",
  ".env.example",
  "package.json",
  "package-lock.json",
  "README.md",
  "LICENSE",
  "NOTICE.md",
  "frontend/package.json",
  "frontend/index.html",
  "frontend/vite.config.js",
  "backend/package.json",
  "backend/catalog.json",
  "backend/data/.gitkeep",
  "stranica-new-year.html",
];
async function collect(folder, extensions) {
  for (const entry of await readdir(path.join(root, folder), {
    withFileTypes: true,
  })) {
    const name = folder + "/" + entry.name;
    if (entry.isSymbolicLink())
      throw Error("Symbolic links are not exported: " + name);
    if (entry.isDirectory()) await collect(name, extensions);
    else if (extensions.includes(path.extname(entry.name))) files.push(name);
  }
}
for (const [folder, extensions] of [
  [".github", [".yml", ".yaml", ".md"]],
  ["frontend/src", [".js", ".jsx", ".css"]],
  ["backend/src", [".js"]],
  ["backend/scripts", [".js"]],
  ["backend/books", [".json", ".md"]],
  ["scripts", [".mjs"]],
  ["tests", [".js", ".jsx"]],
  ["docs", [".md"]],
])
  await collect(folder, extensions);
// Ensure all expected sources exist before creating the destination.
for (const file of files) {
  if (!(await stat(path.join(root, file))).isFile())
    throw Error("Not a regular source file: " + file);
}
await mkdir(path.dirname(output), { recursive: true });
await mkdir(output);
for (const file of [...new Set(files)].sort()) {
  const dest = path.join(output, file);
  await mkdir(path.dirname(dest), { recursive: true });
  await cp(path.join(root, file), dest, { errorOnExist: true, force: false });
}
console.log(
  `Template exported: ${output}\nFiles: ${new Set(files).size}\nLocal databases, .env, accounts, node_modules, caches and build output are excluded.`,
);
