import { defineConfig, type Plugin } from "vite"
import { viteSingleFile } from "vite-plugin-singlefile"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync, rmSync } from "node:fs"
import { resolve, dirname } from "node:path"

const sha256 = (s: string): string => `'sha256-${createHash("sha256").update(s).digest("base64")}'`

/**
 * After everything is inlined, inline the favicon and pin the exact inline script and style with a
 * CSP <meta> tag. (frame-ancestors and other header-only directives can't be set from <meta>; add
 * them as HTTP headers wherever dist/index.html is hosted.)
 */
function inlineCsp(): Plugin {
  let outFile: string
  return {
    name: "inline-csp",
    apply: "build",
    configResolved(c) {
      outFile = resolve(c.root, c.build.outDir, "index.html")
    },
    // Runs after vite-plugin-singlefile has inlined everything and the file is on disk.
    closeBundle() {
      let src = readFileSync(outFile, "utf8")
      // Vite leaves <link rel="icon"> as a separate file; inline it as a data: URI and delete the file.
      src = src.replace(/(<link rel="icon" href=")\.?\/?([^"]+\.svg)"/, (_, pre: string, file: string) => {
        const path = resolve(dirname(outFile), file)
        const uri = `data:image/svg+xml;base64,${readFileSync(path).toString("base64")}`
        rmSync(path)
        return `${pre}${uri}"`
      })
      const hashes = (tag: string) =>
        [...src.matchAll(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`, "g"))].map(m => sha256(m[1]))
      const scripts = hashes("script")
      const styles = hashes("style")
      const csp = [
        "default-src 'none'",
        `script-src ${scripts.join(" ") || "'none'"}`,
        `style-src ${styles.join(" ") || "'none'"}`,
        "img-src data:", // the inlined favicon
        "worker-src blob:", // the inlined decryption worker (see src/lib/decrypt-in-worker.ts)
        "base-uri 'none'",
        "form-action 'none'",
      ].join("; ")
      src = src.replace(/(<meta charset="utf-8">)/,
        `$1\n<meta http-equiv="Content-Security-Policy" content="${csp}">\n<meta name="referrer" content="no-referrer">`)
      writeFileSync(outFile, src)
    },
  }
}

export default defineConfig({
  plugins: [viteSingleFile(), inlineCsp()],
  build: {
    // First versions with Uint8Array.fromBase64 and Blob.bytes().
    target: ["chrome140", "firefox133", "safari18.2"],
    modulePreload: { polyfill: false },
  },
})
