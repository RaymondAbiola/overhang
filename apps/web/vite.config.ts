import { defineConfig } from "vite";
import { createReadStream, existsSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// A local indexer run lands in .data/snapshot; a fresh clone without an API key
// falls back to the dated real sample committed in data/sample.
const local = fileURLToPath(new URL("../../.data/snapshot/", import.meta.url));
const sample = fileURLToPath(new URL("../../data/sample/", import.meta.url));
const snapshot = resolve(
  process.env.OVERHANG_DATA || (existsSync(resolve(local, "summary.json")) ? local : sample),
);

export default defineConfig({
  base: process.env.WEB_BASE || "/overhang/",
  plugins: [
    {
      name: "snapshot-files",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const prefix = `${server.config.base}data/`;
          const pathname = (req.url || "").split("?")[0] || "";
          if (!pathname.startsWith(prefix)) return next();
          let relative: string;
          try {
            relative = decodeURIComponent(pathname.slice(prefix.length));
          } catch {
            res.statusCode = 400;
            res.end("Invalid path");
            return;
          }
          const path = resolve(snapshot, relative);
          if (!path.startsWith(snapshot + sep) || !path.endsWith(".json")) {
            res.statusCode = 403;
            res.end("Invalid snapshot path");
            return;
          }
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Content-Type", "application/json");
          if (!existsSync(path) || !statSync(path).isFile()) {
            res.statusCode = 404;
            res.end('{"error":"Snapshot file not found"}');
            return;
          }
          createReadStream(path).pipe(res);
        });
      },
    },
  ],
});
