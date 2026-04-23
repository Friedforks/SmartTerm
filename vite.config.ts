import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Vite bundles the Electron renderer only. The main + preload are still
// compiled by `tsc` via tsconfig.json.
export default defineConfig({
  root: path.resolve(__dirname, "src/gui/renderer"),
  base: "./",
  resolve: {
    alias: {
      "@fluentui/react-jsx-runtime/jsx-runtime": path.resolve(
        __dirname,
        "node_modules/@fluentui/react-jsx-runtime/lib/jsx-runtime.js"
      ),
      "@fluentui/react-jsx-runtime/jsx-dev-runtime": path.resolve(
        __dirname,
        "node_modules/@fluentui/react-jsx-runtime/lib/jsx-dev-runtime.js"
      ),
      "@fluentui/react-motion-components-preview": path.resolve(
        __dirname,
        "node_modules/@fluentui/react-motion-components-preview/lib/index.js"
      ),
      "@emotion/hash": path.resolve(
        __dirname,
        "node_modules/@emotion/hash/dist/emotion-hash.esm.js"
      ),
      "rtl-css-js/core": path.resolve(
        __dirname,
        "node_modules/rtl-css-js/dist/esm/core.js"
      ),
      marked: path.resolve(__dirname, "node_modules/marked/lib/marked.esm.js"),
      dompurify: path.resolve(__dirname, "node_modules/dompurify/dist/purify.es.mjs"),
    },
  },
  build: {
    outDir: path.resolve(__dirname, "dist/gui/renderer"),
    emptyOutDir: true,
    sourcemap: true,
    target: "chrome124",
    rollupOptions: {
      // Cap concurrent file reads — Fluent UI pulls in hundreds of modules
      // and macOS' system-wide file-table can overflow (ENFILE) on default.
      maxParallelFileOps: 32,
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) {
            return undefined;
          }
          if (id.includes("/@xterm/")) {
            return "xterm";
          }
          if (id.includes("/@fluentui/") || id.includes("/@griffel/")) {
            return "fluent";
          }
          if (id.includes("/react/") || id.includes("/react-dom/") || id.includes("/scheduler/")) {
            return "vendor";
          }
          return undefined;
        },
      },
    },
  },
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
  },
});
