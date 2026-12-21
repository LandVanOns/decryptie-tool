/**
 * Decode base64 or base64url, with or without padding or whitespace. Also accepts "+" that
 * query-string decoding has turned into " ". Throws SyntaxError on anything else.
 */
export const b64decode = (s: string): Uint8Array =>
  Uint8Array.fromBase64(s.replaceAll(" ", "+").replaceAll("-", "+").replaceAll("_", "/"))

/** Keep only the last path segment, drop control characters, cap the length. */
export const safeName = (s: string | null | undefined): string =>
  (s ?? "").split(/[\\/]/).at(-1)!.replace(/\p{Cc}/gu, "").trim().slice(0, 200)

/** Decode as UTF-8 text, or return null if the bytes are not valid UTF-8. */
export const tryDecodeText = (bytes: Uint8Array): string | null => {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}
