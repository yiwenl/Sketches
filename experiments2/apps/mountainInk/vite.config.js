import { defineConfig, searchForWorkspaceRoot } from "vite";
import { fileURLToPath } from "node:url";

export default defineConfig({
  base: "./",
  optimizeDeps: { exclude: ["@belfast/wasm"] },
  server: {
    host: "127.0.0.1",
    port: 5188,
    strictPort: true,
    fs: {
      allow: [
        searchForWorkspaceRoot(process.cwd()),
        fileURLToPath(
          new URL("../../../../belfast/packages/belfast-wasm", import.meta.url),
        ),
      ],
    },
  },
});
