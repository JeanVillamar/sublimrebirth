/* License client configuration. This is the ONLY file to edit when the server address changes.
 * Public data only: never put secrets here.
 *
 * API host: public license API (Cloudflare named tunnel to srv01). Tailnet-only fallback for testing: https://kuskatech-srv01.tail7485ba.ts.net
 * The same origin MUST also appear in panel/index.html, in the CSP connect-src directive; keep both in sync
 * (tests/license.test.cjs verifies they match).
 */
(function (root) {
  root.SFLicenseConfig = {
    apiBase: 'https://licencias.sublimrebirth.com',
    appVersion: '0.9.1',
    // Server lease-signing public keys the panel trusts (base64url raw Ed25519). A lease with any other kid is rejected.
    pinnedKeys: {
      'k4374a663': '3sUvVmCuKi45bwFRUnh5Yg15qyk8ZaVDDehsjG_fwTc'
    },
    requestTimeoutMs: 15000
  };
}(typeof window !== 'undefined' ? window : this));
