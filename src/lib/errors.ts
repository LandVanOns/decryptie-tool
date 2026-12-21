// Limits and user-facing (Dutch) error messages. No dependency on the age library, so the
// page can use these without bundling it; decryption itself runs in the worker.

/** Everything is held in memory, so refuse very large inputs. */
export const MAX_BYTES = 100 * 1024 ** 2

export class TooLargeError extends Error {
  constructor(n: number) {
    super(`Dit bestand is te groot om hier te openen (${(n / 1024 ** 2).toFixed(0)} MB; de limiet is ${MAX_BYTES / 1024 ** 2} MB).`)
    this.name = "TooLargeError"
  }
}

/** The file is a valid age file, but was encrypted to a key rather than a password. */
export class NotPasswordFileError extends Error {
  constructor() {
    super("Dit bestand is versleuteld voor een age-sleutel en niet met een wachtwoord. Je kunt het hier daarom niet openen.")
    this.name = "NotPasswordFileError"
  }
}

export const checkSize = (n: number): void => {
  if (n > MAX_BYTES) throw new TooLargeError(n)
}

/** An error whose message is already written for the user (e.g. one relayed from the worker). */
export class DescribedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "DescribedError"
  }
}

const MESSAGES = {
  wrongPassword: "Onjuist wachtwoord. Controleer op typfouten, extra spaties en hoofdletters/kleine letters.",
  notAgeFile: "Dit lijkt geen versleuteld age-bestand. Controleer of je het juiste bestand hebt gekozen " +
    "(meestal eindigend op .age) of dat je alle tekst hebt geplakt.",
  damaged: "Het bestand lijkt beschadigd of onvolledig. Vraag de afzender om het opnieuw te sturen.",
  tooExpensive: "De wachtwoordbeveiliging van dit bestand staat ongewoon hoog ingesteld. " +
    "Het is geweigerd zodat je browser blijft reageren.",
  outOfMemory: "Er is niet genoeg geheugen om dit bestand te openen. Sluit andere tabbladen en probeer het opnieuw.",
  unknown: "Het bestand kon niet worden geopend. Mogelijk is het beschadigd of geen geldig age-bestand. " +
    "Vraag de afzender om het opnieuw te sturen.",
} as const

/**
 * Turn a decryption failure into a Dutch message for someone who has never heard of age. The
 * library's own (English, technical) message is logged to the console for debugging only.
 */
export const describeError = (err: unknown): string => {
  if (err instanceof TooLargeError || err instanceof NotPasswordFileError || err instanceof DescribedError) {
    return err.message
  }
  console.error("Decryption failed:", err)
  const msg = err instanceof Error ? err.message : String(err)
  if (msg === "no identity matched any of the file's recipients") return MESSAGES.wrongPassword
  if (msg === "scrypt work factor is too high") return MESSAGES.tooExpensive
  // Not age at all: bad armor, wrong first line, binary junk in the header.
  if (/^invalid (version|line length|base64|footer|non-ASCII)/.test(msg)) return MESSAGES.notAgeFile
  // Looks like age but the header or payload is broken or cut short.
  if (/header|stanza|recipient|ciphertext|chunk|stream ended|tag|padding|base64|non-zero|invalid/i.test(msg)) {
    return MESSAGES.damaged
  }
  if (err instanceof RangeError || /memory|allocation/i.test(msg)) return MESSAGES.outOfMemory
  return MESSAGES.unknown
}
