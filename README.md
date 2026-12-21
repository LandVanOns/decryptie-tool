# age-fileshare

A single web page for opening a file that was encrypted with
[age](https://age-encryption.org) and a password. It is meant for recipients who have
never heard of age: they get a `.age` file (or a link) and a password, open the page,
and download the original file.

- **Decrypt only, password only.** Files encrypted for an age key (`age -r …`) can't be
  opened here; the page says so instead of reporting a wrong password.
- **Accepts binary and armored files** (`age -p` and `age -p -a`), without the user having to choose.
- **Everything happens in the browser.** The file and password never leave the device.
  The page sends no requests at all; the recipient can check this in the browser's
  developer tools, on the Network tab.
- **One self-contained file.** The build is a single `dist/index.html`, with nothing loaded
  from anywhere else, so you can host it anywhere or send it as an attachment.

## Sending a file to someone

Encrypt the file with a password using the `age` command-line tool:

```sh
age -p -o rapport.pdf.age rapport.pdf     # prompts for a password
```

Then give the recipient the page and the encrypted file, in one of three ways:

1. **Send the file.** Send `rapport.pdf.age` and the address of the page. The recipient
   chooses the file on the page ("Bestand kiezen").
2. **Send armored text.** Encrypt with `age -p -a` to get text that starts with
   `-----BEGIN AGE ENCRYPTED FILE-----`, which can be pasted into an email or chat. The
   recipient pastes it on the page ("Tekst plakken").
3. **Send a link that contains the file.** See [Links with the file included](#links-with-the-file-included).

Always send the password **by a different channel** from the file or link: for example,
the file by email and the password by text message or phone. Anyone who has both can open
the file.

Choose a strong password (`age -p` offers to generate one if you press Enter at the
prompt). Anyone who gets hold of the encrypted file can try to guess the password
offline, as often as they like.

## Links with the file included

The page can read the encrypted file from its own URL, so the recipient only needs one
link and the password. When the page opens with a file in the link, it selects
"Uit de link die je hebt geopend" automatically.

```
https://your.host/#blob=<base64 of the .age file>&name=<file name>
```

| Parameter | Required | Meaning |
|-----------|----------|---------|
| `blob`    | yes | The encrypted `.age` file (binary or armored), base64-encoded. Standard base64 and base64url are both accepted, with or without `=` padding. |
| `name`    | no  | Filename for the download. A trailing `.age` is removed, so `rapport.pdf.age` and `rapport.pdf` both download as `rapport.pdf`. Without it the download is called `ontsleuteld`. |

To make a link from the command line (works on Linux and macOS):

```sh
f=rapport.pdf.age
echo "https://your.host/#blob=$(base64 < "$f" | tr -d '\n=' | tr '+/' '-_')&name=$f"
```

If the filename contains spaces or other special characters, URL-encode it (a space
becomes `%20`).

**Use `#` rather than `?`.** The parameters can go in the fragment (`#blob=…`) or in the
query string (`?blob=…`), and the fragment wins if both are present. Browsers never send
the fragment to the server, which matters for two reasons:

- **Size.** With `?` the whole file goes to the server in the request, and servers refuse
  long requests. GitHub Pages answers **HTTP 414 "URI Too Long"** once the query string
  reaches somewhere between 4 and 8 KB (measured December 2026), so a `?blob=` link stops
  working for encrypted files larger than about 3–6 KB. The server refuses before the page
  loads, so the page can't even show an error. Most other servers stop around 8 KB by
  default. `#` links aren't affected; see the limits below.
- **Privacy.** With `?` the encrypted file is sent to the server every time the link is
  opened, and may end up in web server logs, proxies and analytics. It is still encrypted,
  but that gives an attacker more places to find it.

Things to know about links:

- **The filename is not encrypted.** Anyone who sees the link can read `name`. Leave it
  out, or use a neutral name, if the filename itself is sensitive.
- **Links are only practical for small files.** Base64 makes the file about a third
  larger, and every step between sender and recipient limits how long a link can be.
  Send the `.age` file itself for anything larger than a few hundred KB. See the table below.
- **The link contains the whole encrypted file.** Treat it like the file: anyone with the
  link and the password can open it.
- Files over 100 MB are refused, whether chosen, pasted or linked, because the page holds
  everything in memory.

#### How long a link can be

| Where | Rough limit | Encrypted file that fits |
|---|---|---|
| GitHub Pages, `?blob=` (measured) | 4–8 KB of query string | about 3–6 KB |
| Most web servers, `?blob=` (nginx, Apache defaults) | about 8 KB | about 6 KB |
| Chrome, Edge, other Chromium browsers | 2 MB of URL | about 1.5 MB |
| Firefox | about 1 MB of URL | about 750 KB |
| Safari | no published limit; very long URLs get unreliable | test it |
| Chat apps, SMS and email | often a few thousand to a few tens of thousands of characters; links may be cut off or wrapped | a few KB to tens of KB |

Only the GitHub Pages figure was measured for this project; the others are typical
defaults and change between versions. In practice the app you send the link through is
usually the tightest limit, so send a test link before relying on it. The 100 MB limit
in the page is a safety net that no link can reach.

## Development

Requires Node.js 20.19+ or 22.12+ (Vite's minimum) to build, and Node.js 25+ to run the
end-to-end test (it uses `Uint8Array.prototype.toBase64`). CI uses Node.js 26.

```sh
npm install
npm run dev         # development server with hot reload
npm run typecheck   # TypeScript (app and Vite config)
npm run build       # type-check, then build dist/index.html
npm run preview     # serve the built file
```

### End-to-end test

`tests/e2e.ts` tests the built `dist/index.html` in headless Chromium, served over HTTP
the way GitHub Pages serves it. It encrypts its own test files at startup with age's
default settings (the same as `age -p`), so nothing binary is committed and decryption is
as slow as with real files.

```sh
npm run test:e2e:install   # once: download headless Chromium (~100 MB, to ~/.cache/ms-playwright)
npm run test:e2e           # build, then run the test
```

CI runs this test on every push and pull request (see [GitHub Pages](#github-pages)).
On a fresh Linux machine the browser may also need system libraries:
`npx playwright-core install --with-deps chromium-headless-shell` (uses `sudo`).

It checks, among other things, that:

- uploaded, pasted-link (`#blob=…&name=…`) and Enter-to-open decryption all work, with the
  right download name and byte-identical contents;
- the page stays responsive while decrypting (a page frozen by main-thread decryption
  fails this check);
- there are no CSP violations, page errors or network requests besides the page itself;
- a wrong password shows the Dutch message and a retry with the right one works;
- the download comes first, and text is offered as a collapsed preview.

### Project structure

```
index.html              page markup and all visible text (Dutch)
vite.config.ts          single-file build, CSP and favicon inlining
.github/workflows/      GitHub Pages deployment
tests/e2e.ts            end-to-end test in headless Chromium
src/
  main.ts               wires the page to the logic
  dom.ts                type-checked element lookups
  styles.css
  assets/favicon.svg
  lib/
    age.ts              decrypt, armor detection (runs in the worker; Node too, for tests)
    errors.ts           size limit, Dutch error messages (no age dependency)
    encoding.ts         base64 decoding, filename sanitising, UTF-8 detection
    share.ts            reads blob/name from the URL
    decrypt-in-worker.ts  starts the worker and waits for its answer
  worker/
    decrypt.worker.ts   runs decryption off the main thread
    protocol.ts         message types between page and worker
```

Decryption uses [`age-encryption`](https://www.npmjs.com/package/age-encryption), the
TypeScript implementation of age by its author.

### Building into one file

[`vite-plugin-singlefile`](https://github.com/richardtallent/vite-plugin-singlefile)
inlines the JavaScript and CSS. A small plugin in `vite.config.ts` then:

- inlines the favicon as a `data:` URI;
- adds a Content-Security-Policy `<meta>` tag that allows only the exact inline script and
  style (by SHA-256 hash) and blocks all network requests (`default-src 'none'`), forms
  and `<base>` tags. It also allows `worker-src blob:`, because Vite inlines the decryption
  worker as text and starts it from a `blob:` URL;
- adds `<meta name="referrer" content="no-referrer">`.

The hashes are computed from the final file, so they stay correct whenever the code changes.

## Hosting

Upload `dist/index.html` to any static host. It also works when opened straight from disk
(`file://`), including links with `#blob=…`.

Some protections can only be set as HTTP headers, not in the page. Configure your host to send:

```
Content-Security-Policy: frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
```

`frame-ancestors` stops other sites from embedding the page in a frame, for example to
trick people into typing their password into it.

### GitHub Pages

`.github/workflows/pages.yml` builds the page, runs the [end-to-end test](#end-to-end-test)
against the built file, and publishes `dist/index.html` on every push to `main`. A failing
test stops the deploy. Pull requests are built and tested but not deployed. The workflow
can also be run by hand from the Actions tab, and it prints the SHA-256 of the published
file in its log, so you can compare it with a local `npm run build`. To enable it once:
in the repository, go to **Settings → Pages → Build and deployment** and set **Source**
to **GitHub Actions**. The page is then at `https://<user>.github.io/<repository>/`.

GitHub Pages doesn't let you set HTTP headers, so the headers above can't be added
there. The CSP in the page still applies; what's lost is mainly `frame-ancestors`.
If that matters, put the site behind a host or CDN that can add headers (for example
Cloudflare or Netlify).

## Security notes

- The CSP blocks all network access, so even compromised code inside the page couldn't
  send the password or file anywhere.
- age's password protection (scrypt) is deliberately slow and memory-hungry, so opening a
  file made by the `age` CLI takes a second or more, and longer on phones. Decryption runs
  in a Web Worker, so the page stays responsive meanwhile and the browser doesn't warn that
  the page is slowing down. A fresh worker is used for each attempt and discarded after,
  which frees scrypt's ~256 MB straight away. Files that ask for an unreasonably high
  setting are refused.
- Decrypted files are offered as `application/octet-stream`, so a decrypted HTML or SVG
  file is downloaded, never displayed as part of the page.
- Text fields have spellcheck turned off, so browser spellcheck services never see the
  contents.

## Browser support

Chrome/Edge 140+, Firefox 133+, Safari 18.2+ (all released in 2025). The page uses
`Uint8Array.fromBase64` and `Blob.bytes()`, which older browsers lack. On an older
browser the page says it is too old and disables the button.
