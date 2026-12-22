import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, cp, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

test("Конфигурация: корневой .env, путь базы и приоритет окружения независимо от cwd", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "stranica-config-"));
  try {
    await mkdir(path.join(temp, "backend/src"), { recursive: true });
    const config = path.join(temp, "backend/src/config.js");
    await cp("backend/src/config.js", config);
    await writeFile(path.join(temp, "package.json"), '\{"type":"module"\}');
    await writeFile(
      path.join(temp, ".env"),
      "SHOP_DB=storage/demo.sqlite3\nPORT=3456\n",
    );
    const env = { ...process.env, PORT: "4567" };
    delete env.SHOP_DB;
    const child = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `const c=await import(${JSON.stringify(pathToFileURL(config).href)});console.log(JSON.stringify({database:c.databasePath,port:process.env.PORT}))`,
      ],
      { env, cwd: tmpdir(), encoding: "utf8" },
    );
    assert.equal(child.status, 0, child.stderr);
    const result = JSON.parse(child.stdout.trim());
    assert.equal(result.database, path.join(temp, "storage/demo.sqlite3"));
    assert.equal(result.port, "4567");
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
});
