import { copyFileSync, mkdirSync, readdirSync } from "node:fs"
import path from "node:path"
import vikeSolid from "vike-solid/vite"
import vike from "vike/plugin"
import { defineConfig, type Plugin } from "vite"
import { homepage, version } from "./siteInfo.ts"

// Local SVGs and GIFs are referenced from `/media/...`, but Vite copies the
// public directory before prerendering runs `localImage`, which populates
// `public/media`. Sync them at the start of the build so they end up in
// `dist/client`.
const syncLocalMedia = (): Plugin => ({
  name: "sync-local-media",
  apply: "build",
  buildStart: () => {
    const sourceDir = path.resolve("content", "media")
    const targetDir = path.resolve("public", "media")
    const copy = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === "cache") continue
        const source = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          copy(source)
        } else if (/\.(svg|gif)$/i.test(entry.name)) {
          const target = path.join(targetDir, path.relative(sourceDir, source))
          mkdirSync(path.dirname(target), { recursive: true })
          copyFileSync(source, target)
        }
      }
    }
    copy(sourceDir)
  },
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [syncLocalMedia(), vike(), vikeSolid()],
  base: process.env.BASE_PATH ?? "/",
  build: {
    sourcemap: true,
  },
  resolve: {
    alias: [
      { find: "#content/", replacement: "/content/" },
      { find: "#component/", replacement: "/component/" },
      { find: "#layout/", replacement: "/layout/" },
      { find: "#pages/", replacement: "/pages/" },
      { find: "#util/", replacement: "/util/" },
    ],
  },
  define: {
    HOMEPAGE: JSON.stringify(homepage),
    VERSION: JSON.stringify(version),
    BUILD_TIME: JSON.stringify(new Date().toISOString()),
  },
})
