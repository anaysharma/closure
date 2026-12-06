import { defineConfig, build as viteBuild } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const swEntry = path.resolve(here, "src/sw.js");

async function bundleServiceWorker() {
  const result = await viteBuild({
    configFile: false,
    logLevel: "silent",
    build: {
      write: false,
      emptyOutDir: false,
      minify: true,
      lib: {
        entry: swEntry,
        formats: ["iife"],
        name: "Closure360SW",
        fileName: () => "sw.js"
      }
    }
  });

  const outputs = Array.isArray(result) ? result : [result];
  for (const out of outputs) {
    const chunk = out.output?.find((item) => item.type === "chunk");
    if (chunk?.code) return chunk.code;
  }
  throw new Error("Failed to build Service Worker bundle.");
}

function closureServiceWorkerPlugin() {
  let devCache = null;

  return {
    name: "closure360-service-worker",
    configureServer(server) {
      server.watcher.on("change", (file) => {
        const normalized = file.replace(/\\/g, "/");
        if (
          normalized.endsWith("/src/sw.js") ||
          normalized.includes("/src/engine/")
        ) {
          devCache = null;
        }
      });

      server.middlewares.use("/sw.js", async (_req, res, next) => {
        try {
          if (!devCache) {
            devCache = await bundleServiceWorker();
          }
          res.setHeader("Content-Type", "application/javascript; charset=utf-8");
          res.setHeader("Cache-Control", "no-cache");
          res.setHeader("Service-Worker-Allowed", "/");
          res.end(devCache);
        } catch (err) {
          next(err);
        }
      });
    },
    async generateBundle() {
      const code = await bundleServiceWorker();
      this.emitFile({
        type: "asset",
        fileName: "sw.js",
        source: code
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), closureServiceWorkerPlugin()],
  server: {
    port: 5173
  },
  worker: {
    format: "es"
  }
});
