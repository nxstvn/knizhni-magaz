import { loadEnvFile } from "node:process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
const envFile = path.join(projectRoot, ".env");
if (existsSync(envFile)) loadEnvFile(envFile);
export const databasePath = path.resolve(
  projectRoot,
  process.env.SHOP_DB || "backend/data/shop.sqlite3",
);
