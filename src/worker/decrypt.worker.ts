// Runs age decryption off the main thread. scrypt (age's password protection) is deliberately
// slow and memory-hard: a few seconds and ~256 MB for files made by the age CLI. On the main
// thread that freezes the page and triggers the browser's "this page is slowing down" warning.
import { decrypt } from "../lib/age.ts"
import { describeError } from "../lib/errors.ts"
import type { DecryptRequest, DecryptResponse } from "./protocol.ts"

const reply = (msg: DecryptResponse, transfer: Transferable[] = []): void => postMessage(msg, { transfer })

addEventListener("message", async (e: MessageEvent<DecryptRequest>) => {
  try {
    const pt = await decrypt(e.data.passphrase, e.data.ciphertext)
    const plaintext = new Uint8Array(pt) // own ArrayBuffer, so it can be transferred without copying
    reply({ ok: true, plaintext }, [plaintext.buffer])
  } catch (err) {
    // Error subclasses don't survive postMessage, so describe the error here, where it happened.
    reply({ ok: false, message: describeError(err) })
  }
})
