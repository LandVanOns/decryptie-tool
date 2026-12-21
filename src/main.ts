import "./styles.css"
import { checkSize, describeError, TooLargeError } from "./lib/errors.ts"
import { decryptInWorker } from "./lib/decrypt-in-worker.ts"
import { tryDecodeText } from "./lib/encoding.ts"
import { readLinkBlob, type LinkBlob } from "./lib/share.ts"
import { byId, checked, setChecked, show } from "./dom.ts"

type Source = "text" | "file" | "link"

/** A problem with what the user gave us, already phrased for them. */
class InputError extends Error {}

interface Input {
  bytes: Uint8Array
  name: string
}

const el = {
  go: byId("go", HTMLButtonElement),
  status: byId("status", HTMLDivElement),
  text: byId("text", HTMLTextAreaElement),
  file: byId("file", HTMLInputElement),
  pass: byId("pass", HTMLInputElement),
  srcLink: byId("srcLink", HTMLInputElement),
  inputs: {
    text: byId("in-text", HTMLDivElement),
    file: byId("in-file", HTMLDivElement),
    link: byId("in-link", HTMLDivElement),
  } satisfies Record<Source, HTMLElement>,
  out: byId("out", HTMLDivElement),
  outText: byId("outText", HTMLTextAreaElement),
  download: byId("download", HTMLAnchorElement),
  preview: byId("preview", HTMLDetailsElement),
  copy: byId("copy", HTMLButtonElement),
}

const status = (msg: string, kind: "ok" | "err" | "busy" = "ok"): void => {
  el.status.textContent = msg
  el.status.className = kind === "ok" ? "" : kind
}

// Uint8Array.fromBase64 and Blob.bytes(): both Baseline since 2025. Fail loudly.
if (!("fromBase64" in Uint8Array) || !("bytes" in Blob.prototype)) {
  status("Deze browser is te oud voor deze pagina. Werk je browser bij.", "err")
  el.go.disabled = true
}

let linkBlob: LinkBlob | null = null
try {
  linkBlob = readLinkBlob()
  if (linkBlob) {
    el.srcLink.disabled = false
    setChecked("source", "link")
    el.inputs.link.textContent = `Het versleutelde bestand (${linkBlob.name || `${linkBlob.bytes.length} bytes`}) ` +
      "zat in de link die je hebt geopend."
  }
} catch (err) {
  status(err instanceof TooLargeError ? err.message : "De link die je hebt geopend lijkt beschadigd of onvolledig. Vraag de afzender om het bestand of een nieuwe link.", "err")
}

const refresh = (): void => {
  const source = checked<Source>("source")
  for (const [key, div] of Object.entries(el.inputs)) show(div, key === source)
}
for (const r of document.querySelectorAll("input[name=source]")) r.addEventListener("change", refresh)
refresh()

const readInput: Record<Source, () => Input | Promise<Input>> = {
  text: () => ({ bytes: new TextEncoder().encode(el.text.value), name: "ontsleuteld" }),
  file: async () => {
    const f = el.file.files?.[0]
    if (!f) throw new InputError("Kies eerst het versleutelde bestand.")
    checkSize(f.size)
    return { bytes: await f.bytes(), name: f.name }
  },
  link: () => {
    if (!linkBlob) throw new InputError("De link die je hebt geopend bevat geen bestand.")
    return { bytes: linkBlob.bytes, name: linkBlob.name || "ontsleuteld" }
  },
}

let lastUrl: string | undefined
const showOutput = (bytes: Uint8Array<ArrayBuffer>, filename: string, text: string | null): void => {
  show(el.out, true)
  // Download is the main result; readable text can also be viewed, collapsed by default so
  // secrets (keys, configs) aren't shown on screen unless the user asks.
  show(el.preview, text !== null)
  el.preview.open = false
  el.outText.value = text ?? ""
  if (lastUrl) URL.revokeObjectURL(lastUrl)
  // A File (not a plain Blob) carries the filename along with the data. The blob: URL itself can't
  // contain a name; the `download` attribute below is what names the saved file in every browser.
  // Opaque type so decrypted HTML/SVG can never be rendered in this origin if the blob URL is opened.
  lastUrl = URL.createObjectURL(new File([bytes], filename, { type: "application/octet-stream" }))
  Object.assign(el.download, {
    href: lastUrl,
    download: filename,
    textContent: `${filename} downloaden (${bytes.length.toLocaleString("nl-NL")} bytes)`,
  })
}

const run = async (): Promise<void> => {
  show(el.out, false)
  const pass = el.pass.value
  if (!pass) return status("Vul het wachtwoord in dat je hebt gekregen.", "err")
  el.go.disabled = true
  status("Bezig met openen… dit kan tot ongeveer tien seconden duren.", "busy")
  try {
    const { bytes, name } = await readInput[checked<Source>("source")]()
    const pt = await decryptInWorker(pass, bytes)
    const text = tryDecodeText(pt)
    showOutput(pt, name.replace(/\.age$/, "") || "ontsleuteld", text)
    status("Klaar! Download het bestand hieronder.")
  } catch (err) {
    status(err instanceof InputError ? err.message : describeError(err), "err")
  } finally {
    el.go.disabled = false
  }
}

el.go.addEventListener("click", run)
el.pass.addEventListener("keydown", e => { if (e.key === "Enter" && !el.go.disabled) void run() })
el.copy.addEventListener("click", () => navigator.clipboard.writeText(el.outText.value))
