// Inlined into the single HTML file and started from a blob: URL (CSP: worker-src blob:).
import DecryptWorker from "../worker/decrypt.worker.ts?worker&inline"
import type { DecryptRequest, DecryptResponse } from "../worker/protocol.ts"
import { DescribedError } from "./errors.ts"

/**
 * Decrypt in a fresh Web Worker, so the page stays responsive. The worker is discarded
 * afterwards, which also releases scrypt's memory straight away.
 * Rejects with a DescribedError whose message is ready to show to the user.
 */
export const decryptInWorker = (passphrase: string, ciphertext: Uint8Array): Promise<Uint8Array<ArrayBuffer>> =>
  new Promise((resolve, reject) => {
    const worker = new DecryptWorker()
    worker.addEventListener("message", (e: MessageEvent<DecryptResponse>) => {
      worker.terminate()
      if (e.data.ok) resolve(e.data.plaintext)
      else reject(new DescribedError(e.data.message))
    })
    worker.addEventListener("error", e => {
      worker.terminate()
      console.error("Decryption worker failed:", e.message || e)
      reject(e.error ?? new Error(e.message || "worker error"))
    })
    // Copy, don't transfer: the caller may reuse `ciphertext` for another attempt (e.g. a wrong password).
    worker.postMessage({ passphrase, ciphertext } satisfies DecryptRequest)
  })
