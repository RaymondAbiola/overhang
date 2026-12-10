import { defineConfig } from "vite";
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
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
      // MIT, Apache-2.0 and the fonts' OFL all require their notices to travel with
      // the code we ship, and the bundler strips them. Write them out from the
      // packages actually in the bundle, so the list stays right as deps change.
      name: "third-party-notices",
      apply: "build",
      generateBundle() {
        const packages = new Map<string, string>();
        for (const raw of this.getModuleIds()) {
          const id = raw.replace(/^\0/, "").split("?")[0]!;
          const m = id.match(/^(.*\/node_modules\/((?:@[^/]+\/)?[^/]+))\//);
          if (m && !m[2]!.startsWith(".")) packages.set(m[2]!, m[1]!);
        }
        const sections = [...packages].sort(([a], [b]) => a.localeCompare(b)).map(([, dir]) => {
          const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { name: string; version: string; license?: string };
          const files = readdirSync(dir);
          const licence = files.find((f) => /^(licen[cs]e|copying)/i.test(f));
          const notice = files.find((f) => /^notice/i.test(f));
          return [
            `${pkg.name}@${pkg.version} (${pkg.license ?? "see below"})`,
            licence ? readFileSync(join(dir, licence), "utf8").trim() : `License: ${pkg.license ?? "not stated"}`,
            notice ? readFileSync(join(dir, notice), "utf8").trim() : "",
          ].filter(Boolean).join("\n\n");
        });
        this.emitFile({
          type: "asset",
          fileName: "third-party-licenses.txt",
          source: `Overhang includes the following third-party software.\n\n${sections.join(`\n\n${"=".repeat(72)}\n\n`)}\n`,
        });
      },
    },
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
