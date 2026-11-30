# Vendored third-party libraries

Obtained with `npm pack <pkg>@<version> --ignore-scripts` inside a `node:20-alpine` container (npm verifies the registry
integrity of the tarball). No package scripts were run; only the minified build file and the license were copied.
Both are plain ES5 and attach to the global object (`nacl`, `sha256`) when loaded with `<script>`; in Node they use `module.exports`.

| file | package | version | license | source | SHA-256 |
|---|---|---|---|---|---|
| `nacl-fast.min.js` | tweetnacl | 1.0.3 | Unlicense (public domain), see `tweetnacl.LICENSE` | https://registry.npmjs.org/tweetnacl/-/tweetnacl-1.0.3.tgz (package/nacl-fast.min.js) | `3ec535c004aeeb225785d8e93fb33bf99f52e399bd7dfc01969b5629baea5131` |
| `sha256.min.js` | js-sha256 | 0.11.0 | MIT, see `js-sha256.LICENSE` | https://registry.npmjs.org/js-sha256/-/js-sha256-0.11.0.tgz (package/build/sha256.min.js) | `5e623445991d81ba5fb0abf201d7a6d45c9010c1f2e11377fefa8e8054572953` |

`tweetnacl` needs `crypto.getRandomValues` (browser/CEP) or Node `crypto` for its PRNG; it throws "no PRNG" otherwise.
To update: repeat the procedure with the new version and refresh the hashes above (tests/license.test.cjs checks them).
