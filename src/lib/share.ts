import { b64decode, safeName } from "./encoding.ts"
import { checkSize } from "./errors.ts"

export interface LinkBlob {
  bytes: Uint8Array
  /** Sanitized suggested filename, or "" if none was given. */
  name: string
}

/**
 * Read `blob` (and optional `name`) from the URL. The #fragment is preferred because browsers
 * never send it to the server, so the ciphertext stays out of logs and proxies; ?query is still
 * accepted. Returns null if there is no blob; throws if it is invalid or too large.
 */
export const readLinkBlob = (loc: Location = location): LinkBlob | null => {
  const params = new URLSearchParams(loc.hash.slice(1))
  for (const [k, v] of new URLSearchParams(loc.search)) if (!params.has(k)) params.set(k, v)
  const blob = params.get("blob")
  if (blob === null) return null
  // Refuse before decoding, so an oversized link is never decoded into memory. Every 4 base64
  // characters hold at most 3 bytes, so this is an upper bound on the decoded size: padding and
  // whitespace only make the real size smaller, and if this passes, the real size does too.
  checkSize(Math.floor(blob.length * 3 / 4))
  const bytes = b64decode(blob)
  return { bytes, name: safeName(params.get("name")) }
}
