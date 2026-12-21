import { Decrypter, armor } from "age-encryption"
import { NotPasswordFileError } from "./errors.ts"

const ARMOR_HEADER = "-----BEGIN AGE ENCRYPTED FILE-----"

/** Stanza types from an age header ("-> scrypt …", "-> X25519 …"), or null if it isn't one. */
const stanzaTypes = (bytes: Uint8Array): string[] | null => {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 16 * 1024))
  if (!head.startsWith("age-encryption.org/v1\n")) return null
  return [...head.split("\n---", 1)[0]!.matchAll(/^-> (\S+)/gm)].map(m => m[1]!)
}

/** If bytes are an armored age file, return the binary form; otherwise return them as-is. */
export const unarmor = (bytes: Uint8Array): Uint8Array => {
  const head = new TextDecoder().decode(bytes.subarray(0, 64)).trimStart()
  return head.startsWith(ARMOR_HEADER) ? armor.decode(new TextDecoder().decode(bytes)) : bytes
}

/** Decrypts binary or armored ciphertext. */
export const decrypt = async (passphrase: string, ciphertext: Uint8Array): Promise<Uint8Array> => {
  const d = new Decrypter()
  d.addPassphrase(passphrase)
  const binary = unarmor(ciphertext)
  const types = stanzaTypes(binary)
  if (types && !types.includes("scrypt")) throw new NotPasswordFileError()
  return d.decrypt(binary)
}
