import { defineConfig, loadEnv } from "vite";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../", import.meta.url));
export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, root, ""), ...process.env };
  return {
    server: {
      port: Number(env.DEV_PORT || 5173),
      strictPort: true,
      proxy: { "/api": env.API_PROXY_TARGET || "http://127.0.0.1:3001" },
    },
  };
});
