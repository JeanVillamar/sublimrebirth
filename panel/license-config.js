/* License client configuration. This is the ONLY file to edit when the server address changes.
 * Public data only: never put secrets here.
 *
 * API host: MagicDNS name of srv01 in the owner tailnet (Tailscale Serve HTTPS). Keep in sync with the CSP connect-src in index.html.
 * The same origin MUST also appear in panel/index.html, in the CSP connect-src directive; keep both in sync
 * (tests/license.test.cjs verifies they match).
 */
(function (root) {
  root.SFLicenseConfig = {
    apiBase: 'https://kuskatech-srv01.tail7485ba.ts.net',
    appVersion: '0.9.1',
    // Server lease-signing public keys the panel trusts (base64url raw Ed25519). A lease with any other kid is rejected.
    pinnedKeys: {
      'k4374a663': '3sUvVmCuKi45bwFRUnh5Yg15qyk8ZaVDDehsjG_fwTc'
    },
    requestTimeoutMs: 15000
  };
}(typeof window !== 'undefined' ? window : this));
