import { cpSync, createReadStream, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

const OUT_DIR = resolve(__dirname, "../public/app");

/**
 * Publishes /app/preload.json, the list the splash reads to load the whole
 * app while it plays (public/assets/hype.js): every built script and
 * stylesheet, the app's entry, the prewarm entry (src/prewarm.ts) and the chunks it imports, and the
 * Google Fonts stylesheet the app's index.html links, every file the code
 * fetches by address (the emoji picker's data), and the emoji warm-up entry
 * (src/app/prewarmEmoji.ts), which readies the Feed's emoji panel. It reads Vite's own
 * manifest, so a chunk added later is listed without a change here.
 *
 * Inputs: none; runs once after the build has written its files.
 * Output: public/app/preload.json, as
 *   { entry, prewarm, emoji, shared: [...], scripts: [...], styles: [...], data: [...], fonts: [...] }, every path from the site's root.
 * Examples (checked after `npm run build`):
 *   { "entry": "/app/assets/index-<hash>.js", "prewarm": "/app/assets/prewarm-<hash>.js", "emoji": "/app/assets/emoji-<hash>.js", "shared": [Firebase chunk],
 *     "scripts": [entry, Firebase chunk, TripMap chunk, …], "styles": [index, TripMap], "data": [the emoji data],
 *     "fonts": [Google Fonts CSS] }
 */
function preloadList(): Plugin {
  return {
    name: "travel-preload-list",
    apply: "build",
    writeBundle() {
      type Entry = { file: string; css?: string[]; assets?: string[]; imports?: string[]; isEntry?: boolean; name?: string; src?: string };
      const manifest = JSON.parse(readFileSync(resolve(OUT_DIR, ".vite/manifest.json"), "utf8")) as Record<string, Entry>;
      const at = (file: string) => `/app/${file}`;
      const entries = Object.values(manifest);
      const entry = entries.find((item) => item.isEntry && item.src === "index.html");
      const prewarm = entries.find((item) => item.isEntry && item.src === "src/prewarm.ts");
      const emoji = entries.find((item) => item.isEntry && item.src === "src/app/prewarmEmoji.ts");
      // The chunks the prewarm script imports (the Firebase chunk), so the splash fetches them beside it, not after it.
      const shared = (prewarm?.imports ?? []).map((key) => at(manifest[key].file));
      const scripts = [...new Set(entries.map((item) => item.file).filter((file) => file.endsWith(".js")))].map(at);
      const styles = [...new Set(entries.flatMap((item) => [item.file, ...(item.css ?? [])]).filter((file) => file.endsWith(".css")))].map(at);
      // Files the code fetches by address, such as the emoji picker's data in Activity.
      const data = [...new Set(entries.flatMap((item) => item.assets ?? []))].map(at);
      const fonts = [...readFileSync(resolve(__dirname, "index.html"), "utf8").matchAll(/href="(https:\/\/fonts\.googleapis\.com\/css2[^"]+)"/g)].map((match) =>
        match[1].replace(/&amp;/g, "&"),
      );
      const list = { entry: entry && at(entry.file), prewarm: prewarm && at(prewarm.file), emoji: emoji && at(emoji.file), shared, scripts, styles, data, fonts };
      writeFileSync(resolve(OUT_DIR, "preload.json"), JSON.stringify(list, null, 1));
    },
  };
}

/** Where index.html takes the page's start-up script: right after #root, so it runs before anything is drawn. */
const FIRST_PAINT_SLOT = "<!-- first paint -->";

/**
 * Puts the page's start-up into index.html as one small inline script, in
 * place of FIRST_PAINT_SLOT: the splash over the trip page
 * (src/app/splashScreen.ts), then the first paint from the trip this device
 * kept (src/app/firstPaint.ts). It runs while the page is read, before the
 * app's code, so the splash plays at once while the app draws the trip under
 * it, and a load never shows the charcoal shell while the network answers
 * (design exceptions 63 and 64). The script is bundled from the app's own
 * modules (the route, the pass, the kept trip, the flyer's words), so the
 * start-up and the app never hold two copies of a rule. The dev server and
 * the build both run it; a page without the slot fails, so the slot cannot be
 * lost unnoticed. Firebase Hosting sets no Content-Security-Policy
 * (firebase.json), so an inline script runs.
 *
 * Inputs: none; index.html with FIRST_PAINT_SLOT after <div id="root">.
 * Output: the Vite plugin.
 * Examples (checked after `npx vite build --mode development`):
 *   public/app/index.html → <div id="root">…</div><script>(()=>{…})();</script>, about 6 kB
 */
function firstPaint(): Plugin {
  return {
    name: "travel-first-paint",
    async transformIndexHtml(html) {
      if (!html.includes(FIRST_PAINT_SLOT)) throw new Error(`index.html has no ${FIRST_PAINT_SLOT} for the first paint`);
      const bundle = await build({
        stdin: {
          contents: 'import { showSplash } from "./src/app/splashScreen"; import { paintFirst } from "./src/app/firstPaint"; showSplash(); paintFirst();',
          resolveDir: __dirname,
          loader: "ts",
        },
        bundle: true,
        write: false,
        format: "iife",
        minify: true,
        target: "es2019",
        logLevel: "silent",
      });
      const script = bundle.outputFiles[0].text.trim().replace(/<\/script/gi, "<\\/script");
      return html.replace(FIRST_PAINT_SLOT, `<script>${script}</script>`);
    },
  };
}

// The app is served at /trip/<tripId> through a hosting rewrite, so its
// files live under /app/. The build writes into public/app and nowhere else:
// emptyOutDir clears that one folder, never public/ with the hype pages.
// Three entries: the app; the splash's prewarm script, which shares the app's Firebase chunk; and the splash's
// emoji warm-up, which shares the emoji code with the app.
export default defineConfig({
  base: "/app/",
  plugins: [react(), firstPaint(), preloadList(), twemoji()],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    manifest: true,
    rollupOptions: {
      input: { index: resolve(__dirname, "index.html"), prewarm: resolve(__dirname, "src/prewarm.ts"), emoji: resolve(__dirname, "src/app/prewarmEmoji.ts") },
      // The code both entries share, under one plain name.
      output: {
        manualChunks: (id) =>
          /node_modules\/(firebase|@firebase)\//.test(id) || /src\/lib\/(firebase|paths|snapshot)\.ts$/.test(id) ? "firebase" : undefined,
      },
    },
  },
  test: {
    include: ["src/**/*.test.ts", "tests/**/*.test.ts"],
  },
});

/**
 * Serves Twemoji's pictures from this site, at /app/twemoji/<codepoints>.svg,
 * so the Feed draws Discord's emoji on every phone without a third-party CDN:
 * the dev server reads them from @twemoji/svg, and the build copies them into
 * the output. The emoji warm-up (src/features/activity/lib/warm.ts) fetches the grid's ones ahead of a tap.
 * Inputs: none. Output: the Vite plugin.
 * Examples (checked in the browser): GET /app/twemoji/1f525.svg → the flame; GET /app/twemoji/../x → 404
 */
function twemoji(): Plugin {
  const dir = resolve(__dirname, "node_modules/@twemoji/svg");
  return {
    name: "twemoji",
    configureServer(server) {
      server.middlewares.use("/app/twemoji/", (req, res) => {
        const name = (req.url ?? "").split("?")[0].replace(/^\//, "");
        const file = join(dir, name);
        if (!/^[0-9a-f-]+\.svg$/.test(name) || !existsSync(file)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader("Content-Type", "image/svg+xml");
        createReadStream(file).pipe(res);
      });
    },
    writeBundle(options) {
      cpSync(dir, join(options.dir!, "twemoji"), { recursive: true, filter: (source) => source === dir || source.endsWith(".svg") });
    },
  };
}
