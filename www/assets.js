// ===== Model loading. In the public repo/APK the models are encrypted; your access code unlocks them. =====
let PASS = null, KEY = null, KEY_SALT = null;
const enc = new TextEncoder();
const ACCESS_KEY = 'nf_access';

async function deriveKey(salt) {
  if (KEY && KEY_SALT && KEY_SALT.every((v, i) => v === salt[i])) return KEY;
  const base = await crypto.subtle.importKey('raw', enc.encode(PASS || ''), 'PBKDF2', false, ['deriveKey']);
  KEY = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  KEY_SALT = salt; return KEY;
}
async function decryptFile(name) {
  const r = await fetch(`models/${name}.bin`); if (!r.ok) throw new Error('missing ' + name);
  const buf = new Uint8Array(await r.arrayBuffer());
  const k = await deriveKey(buf.slice(0, 16));
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf.slice(16, 28) }, k, buf.slice(28));
  const stream = new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'));
  return await new Response(stream).text();
}
// true when the plain (unencrypted) models are present, e.g. the private preview
export async function modelsArePlain() {
  try { const r = await fetch('models/mocap.json', { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch (e) { return false; }
}
// returns the glTF JSON text for a model
export async function loadModelData(name) {
  if (await plainCache()) { const r = await fetch(`models/${name}.json`); if (r.ok) return await r.text(); }
  return decryptFile(name);
}
let _plain;
async function plainCache() { if (_plain === undefined) _plain = await modelsArePlain(); return _plain; }
// try an access code; remembers it on this device when it works
export async function tryAccessCode(code) {
  PASS = String(code || '').trim().toLowerCase(); KEY = null;
  try { const t = await decryptFile('check'); if (t === 'naruto-fighter-ok') { try { localStorage.setItem(ACCESS_KEY, PASS); } catch (e) {} return true; } } catch (e) {}
  PASS = null; KEY = null; return false;
}
export function savedAccessCode() { try { return localStorage.getItem(ACCESS_KEY); } catch (e) { return null; } }
export function forgetAccessCode() { try { localStorage.removeItem(ACCESS_KEY); } catch (e) {} }
