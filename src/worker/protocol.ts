// Messages between the page and the decryption worker.

export interface DecryptRequest {
  passphrase: string
  ciphertext: Uint8Array
}

export type DecryptResponse =
  | { ok: true; plaintext: Uint8Array<ArrayBuffer> }
  /** `message` is already the Dutch, user-facing text (see describeError). */
  | { ok: false; message: string }
