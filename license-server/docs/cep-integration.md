# CEP panel integration notes (sketch, not yet implemented in the plugin)

`tests/sim_client.py` is the executable reference of the rules below (tested against the real server).

**Unverified assumptions (must be checked on a real Illustrator CC 2017 CEP panel before relying on this):**
- That the panel's Node context (`--enable-nodejs`, `--mixed-context`) exposes `require('crypto')`.
- That the bundled Node version supports Ed25519 (`crypto.sign(null, data, key)` needs Node >= 12 / OpenSSL 1.1.1).
  CEP 8 (CC 2017) ships a much older Node (around 6/7): **Ed25519 may not be available**. If so the client needs a
  pure-JS Ed25519 library (for example tweetnacl, vendored in the panel) for both signing and lease verification.
- That `fetch` is absent (use `XMLHttpRequest` or Node `https`), and no ES6 beyond what the CEP Chromium supports.

## Rules the client must follow

1. First run: generate an Ed25519 keypair, store the seed in the panel's user data folder (documented limitation: a copied
   file plus lease works on another machine only with the private key, which is also in that folder; OS protection pending).
2. `device_id = sha256hex(raw public key)`. Sign `METHOD\nPATH\nsha256hex(body)\ntimestamp\nnonce` for every call.
3. Fetch `/v1/keys` once and cache it; refetch when a lease has an unknown `kid`.
4. Verify every lease: signature with the `kid` key, `device_id` equals own, `status == "active"`.
5. Allowed until `min(lease_expires_at, license_expires_at)` on the **local clock**, with rollback detection (see API.md).
6. Renew at startup and every 24 h while online. On a well-formed `license_*`/`activation_not_found` error, stop trusting
   the lease. On network error/timeout/5xx/non-JSON, keep working until lease expiry.
7. Offer a "Deactivate this computer" action (frees the seat), and show masked device labels on `device_limit_reached`.
8. Never log the license key; never send anything beyond the fields in API.md.

## ES5-friendly sketch (Node `crypto` path, if available)

```js
var crypto = require('crypto');
var https = require('https');          // or XMLHttpRequest

function b64u(buf) { return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function unb64u(s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; return Buffer.from(s, 'base64'); }

// Ed25519 keys as DER (PKCS8 / SPKI). Raw 32-byte public key = last 32 bytes of the SPKI DER.
function newKeypair() {
  var kp = crypto.generateKeyPairSync('ed25519');   // may NOT exist on CEP 2017's Node: verify first
  return {
    privatePem: kp.privateKey.export({type: 'pkcs8', format: 'pem'}),
    publicRaw: kp.publicKey.export({type: 'spki', format: 'der'}).slice(-32)
  };
}

function signRequest(privateKey, method, path, bodyStr) {
  var ts = String(Math.floor(Date.now() / 1000));
  var nonce = crypto.randomBytes(16).toString('hex');
  var bodyHash = crypto.createHash('sha256').update(bodyStr || '').digest('hex');
  var canonical = method + '\n' + path + '\n' + bodyHash + '\n' + ts + '\n' + nonce;
  return { ts: ts, nonce: nonce, sig: b64u(crypto.sign(null, Buffer.from(canonical, 'utf8'), privateKey)) };
}

function verifyLease(token, keysByKid, myDeviceId) {
  var parts = token.split('.');
  if (parts.length !== 2) return null;
  var payloadBytes = unb64u(parts[0]);
  var payload = JSON.parse(payloadBytes.toString('utf8'));
  var pubRaw = keysByKid[payload.kid];
  if (!pubRaw) return null;                          // unknown kid: refetch /v1/keys
  var spki = Buffer.concat([Buffer.from('302a300506032b6570032100', 'hex'), unb64u(pubRaw)]);
  var key = crypto.createPublicKey({key: spki, format: 'der', type: 'spki'});
  if (!crypto.verify(null, payloadBytes, key, unb64u(parts[1]))) return null;
  if (payload.device_id !== myDeviceId || payload.status !== 'active') return null;
  return payload;
}
```

State machine (same as `sim_client.py`): `unactivated`, `valid`, `valid_offline`, `expired`, `invalid`, `service_unavailable`.
UI copy suggestions: "valid_offline" -> "Working offline until <date>"; "service_unavailable" -> "Could not reach the
license service; connect to the internet to continue"; clock rollback -> "Your computer clock looks wrong".
