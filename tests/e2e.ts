// End-to-end test of the built page (dist/index.html) in headless Chromium.
//
//   npm run test:e2e:install   # once: download the browser
//   npm run test:e2e           # builds, then runs this file
//
// Test files are encrypted at startup with age's default scrypt work factor (2^18, the same as
// `age -p`), so decryption is as slow as with real files and responsiveness is measured honestly.
import { chromium, type Browser, type Page } from "playwright-core"
import { Encrypter } from "age-encryption"
import { createServer } from "node:http"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { AddressInfo } from "node:net"

declare global {
  interface Window { __ticks: number; __iv: ReturnType<typeof setInterval> }
}

const PASSWORD = "correct horse battery"
const distHtml = readFileSync(join(import.meta.dirname, "../dist/index.html"))

// --- Fixtures -----------------------------------------------------------------------------------

const dir = mkdtempSync(join(tmpdir(), "age-fileshare-e2e-"))
const fixture = (name: string, data: Uint8Array | string): string => {
  writeFileSync(join(dir, name), data)
  return join(dir, name)
}
const encrypt = async (data: Uint8Array | string): Promise<Uint8Array> => {
  const e = new Encrypter()
  e.setPassphrase(PASSWORD)
  return e.encrypt(data)
}

const wgConf = "[Interface]\nPrivateKey = aGVsbG8gd29ybGQgaGVsbG8gd29ybGQgaGVsbG8gd28=\nAddress = 10.8.0.2/32\n"
const wgCiphertext = await encrypt(wgConf)
const wgAge = fixture("wg0.conf.age", wgCiphertext)
const photo = crypto.getRandomValues(new Uint8Array(3000))
const photoAge = fixture("photo.bin.age", await encrypt(photo))

// --- Server: serve dist/index.html at / like a static host (GitHub Pages) would --------------

const server = createServer((req, res) => {
  if (new URL(req.url ?? "/", "http://x").pathname === "/") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(distHtml)
  } else {
    res.writeHead(404).end()
  }
}).listen(0, "127.0.0.1")
await new Promise(resolve => server.on("listening", resolve))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`

// --- Helpers ------------------------------------------------------------------------------------

const results: { ok: boolean; line: string }[] = []
const check = (name: string, ok: boolean, detail = ""): void => {
  results.push({ ok, line: `${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}` })
}

interface Log { console: string[]; requests: string[] }

const openPage = async (browser: Browser, url: string): Promise<{ page: Page; log: Log }> => {
  const page = await browser.newPage({ acceptDownloads: true })
  const log: Log = { console: [], requests: [] }
  page.on("console", m => log.console.push(`${m.type()}: ${m.text()}`))
  page.on("pageerror", e => log.console.push(`pageerror: ${e.message}`))
  page.on("request", r => log.requests.push(r.url()))
  await page.goto(url)
  return { page, log }
}

const status = async (page: Page): Promise<string> => (await page.textContent("#status")) ?? ""

/**
 * Wait for a final state: success ("Klaar!") or an error. (Not "not busy": a page frozen by
 * main-thread decryption can go busy → done before the test ever sees "busy".)
 */
const waitDone = (page: Page) =>
  page.waitForFunction(() => {
    const el = document.querySelector("#status")!
    return el.classList.contains("err") || (el.textContent ?? "").startsWith("Klaar!")
  }, null, { timeout: 60_000 })

/** Run one scenario; a crash counts as a failure instead of aborting the whole run. */
const scenario = async (name: string, fn: () => Promise<void>): Promise<void> => {
  try {
    await fn()
  } catch (err) {
    check(`${name}: scenario crashed`, false, err instanceof Error ? err.message.split("\n")[0] : String(err))
  }
}

/**
 * Click "open" and count main-thread timer ticks meanwhile: a page frozen by decryption gets
 * almost none, a responsive one about one per 50 ms.
 */
const decryptAndMeasure = async (page: Page) => {
  await page.evaluate(() => {
    window.__ticks = 0
    window.__iv = setInterval(() => window.__ticks++, 50)
  })
  const start = Date.now()
  await page.click("#go")
  await waitDone(page)
  const secs = (Date.now() - start) / 1000
  const ticks = await page.evaluate(() => {
    clearInterval(window.__iv)
    return window.__ticks
  })
  return { secs, ticks, status: await status(page) }
}

const download = async (page: Page) => {
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#download")])
  return { name: dl.suggestedFilename(), bytes: readFileSync(await dl.path()) }
}

// --- Tests --------------------------------------------------------------------------------------

const browser = await chromium.launch()
try {
  // Text file via upload.
  await scenario("Text file via upload", async () => {
    const { page, log } = await openPage(browser, base)
    await page.setInputFiles("#file", wgAge)
    await page.fill("#pass", PASSWORD)
    const r = await decryptAndMeasure(page)
    check("upload + correct password decrypts", r.status.startsWith("Klaar!"), `${r.secs.toFixed(1)} s: ${r.status}`)
    // Allow some slack for timer throttling; a frozen page would get ~0.
    check("page stays responsive while decrypting", r.ticks >= r.secs * 10,
      `${r.ticks} timer ticks in ${r.secs.toFixed(1)} s, ~${Math.round(r.secs * 20)} expected`)
    check("download is the first thing in the result",
      await page.evaluate(() => document.querySelector("#out")!.firstElementChild!.contains(document.querySelector("#download"))))
    const linkText = (await page.textContent("#download")) ?? ""
    check("download link text", linkText.startsWith("wg0.conf downloaden"), linkText)
    check("text preview offered but collapsed",
      (await page.isVisible("#preview")) && !(await page.evaluate(() => document.querySelector<HTMLDetailsElement>("#preview")!.open)))
    const dl = await download(page)
    check("downloaded file name and contents", dl.name === "wg0.conf" && dl.bytes.toString("utf8") === wgConf, dl.name)
    await page.click("#preview summary")
    check("preview shows the text when opened", (await page.inputValue("#outText")) === wgConf)

    const csp = log.console.filter(l => /Content Security Policy|Refused/i.test(l))
    check("no CSP violations", csp.length === 0, csp.join(" | "))
    const http = log.requests.filter(u => u.startsWith("http"))
    check("no network requests besides the page", http.length === 1 && http[0] === base, http.join(", "))
    const errors = log.console.filter(l => l.startsWith("pageerror"))
    check("no page errors", errors.length === 0, errors.join(" | "))
    await page.close()
  })

  // Wrong password, then retry with the right one (the input must still be usable).
  await scenario("Wrong password, then retry with the right one (the input must still be usable)", async () => {
    const { page } = await openPage(browser, base)
    await page.setInputFiles("#file", photoAge)
    await page.fill("#pass", "wrong")
    const r1 = await decryptAndMeasure(page)
    check("wrong password shows Dutch message", r1.status.startsWith("Onjuist wachtwoord"), r1.status)
    check("no result shown after wrong password", !(await page.isVisible("#out")))
    await page.fill("#pass", PASSWORD)
    const r2 = await decryptAndMeasure(page)
    check("retry with correct password works", r2.status.startsWith("Klaar!"), r2.status)
    check("binary file: no text preview", !(await page.isVisible("#preview")))
    const dl = await download(page)
    check("binary download is byte-identical", dl.name === "photo.bin" && Buffer.compare(dl.bytes, photo) === 0, dl.name)
    await page.close()
  })

  // Link with the file in the fragment, opened with Enter in the password field.
  await scenario("Link with the file in the fragment, opened with Enter in the password field", async () => {
    const blob = wgCiphertext.toBase64({ alphabet: "base64url", omitPadding: true })
    const { page } = await openPage(browser, `${base}#blob=${blob}&name=wg0.conf.age`)
    check("link selects 'from link' automatically", await page.isChecked("#srcLink"))
    await page.fill("#pass", PASSWORD)
    await page.press("#pass", "Enter")
    await waitDone(page)
    check("decrypt from #blob link via Enter", (await status(page)).startsWith("Klaar!"), await status(page))
    check("link name used for download", ((await page.textContent("#download")) ?? "").startsWith("wg0.conf downloaden"))
    await page.close()
  })

  // Spinner while busy.
  await scenario("Spinner while busy", async () => {
    const { page } = await openPage(browser, base)
    await page.setInputFiles("#file", wgAge)
    await page.fill("#pass", PASSWORD)
    await page.click("#go")
    const cls = await page.evaluate(() => document.querySelector("#status")!.className)
    const anim = await page.evaluate(() => getComputedStyle(document.querySelector("#status")!, "::before").animationName)
    check("busy state with spinner animation", cls === "busy" && anim === "spin", `class=${cls}, animation=${anim}`)
    await page.close()
  })
} finally {
  await browser.close()
  server.close()
  rmSync(dir, { recursive: true, force: true })
}

console.log(results.map(r => r.line).join("\n"))
const failed = results.filter(r => !r.ok).length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exitCode = failed ? 1 : 0
