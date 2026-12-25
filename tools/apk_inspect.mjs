#!/usr/bin/env node
/* [APK RELEASE 2026-12-24] tools/apk_inspect.mjs — pure-JS APK inspector.
 *
 * WHY THIS EXISTS
 *   The release pipeline must prove, on a plain Node runner and on the owner's
 *   machine, that the published file really is OUR app:
 *     - package id      == com.sokohai.app
 *     - versionCode / versionName == the ones we claim on the website
 *     - it is a RELEASE build (not debuggable, not signed by "CN=Android Debug")
 *     - it is signed, and the signer certificate matches the one we published
 *   `aapt` + `apksigner` can answer those questions, but they only exist where
 *   the Android SDK is installed. This module reads the same facts straight out
 *   of the APK container, so verification is possible anywhere Node runs —
 *   including the final "download it and check it" test.
 *
 * WHAT IT READS (no third-party dependencies)
 *   1. ZIP end-of-central-directory -> central directory -> AndroidManifest.xml
 *   2. binary AndroidManifest.xml (AXML: string pool + resource map + elements)
 *        -> package, versionCode, versionName, application/debuggable
 *   3. APK Signing Block ("APK Sig Block 42") -> v2 (0x7109871a),
 *        v3 (0xf05368c0) and v3.1 (0x1b93ad61) signer certificates
 *        -> signer certificate SHA-256 + whether the cert is the Android debug key
 *
 * WHAT IT DOES NOT DO
 *   It does not decide trust. It reports facts; tools/verify_android_release.mjs
 *   decides pass/fail (fail-closed). It never modifies the APK.
 *
 *   import { inspectApk } from './apk_inspect.mjs';
 *   const info = inspectApk(fs.readFileSync('app.apk'));
 */
import zlib from 'node:zlib';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const PACKAGE_ID = 'com.sokohai.app';
export const APK_SIG_MAGIC = 'APK Sig Block 42';
export const SIG_ID = { V2: 0x7109871a, V3: 0xf05368c0, V3_1: 0x1b93ad61 };
export const ANDROID_NS = 0x01010000;

/* ------------------------------------------------------------------ *
 * ZIP container
 * ------------------------------------------------------------------ */

/** Offset of the End Of Central Directory record, or -1. */
function findEocd(buf) {
  const sig = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
  // EOCD is at most 22 + 65535 bytes from the end.
  const from = Math.max(0, buf.length - (22 + 0xffff));
  for (let i = buf.length - 22; i >= from; i--) {
    if (buf.compare(sig, 0, 4, i, i + 4) === 0) return i;
  }
  return -1;
}

/** List every entry: { name, method, localOffset, compressedSize, uncompressedSize }. */
export function listZipEntries(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('not a ZIP/APK file (no end-of-central-directory record)');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = [];
  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('corrupt central directory at entry ' + i);
    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const uncompressedSize = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    out.push({ name, method, localOffset, compressedSize, uncompressedSize });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}

/** Uncompressed bytes of one ZIP entry (stored or DEFLATE). */
export function readZipEntry(buf, name) {
  const e = listZipEntries(buf).find((x) => x.name === name);
  if (!e) return null;
  const lh = e.localOffset;
  if (buf.readUInt32LE(lh) !== 0x04034b50) throw new Error('corrupt local header for ' + name);
  const nameLen = buf.readUInt16LE(lh + 26);
  const extraLen = buf.readUInt16LE(lh + 28);
  const start = lh + 30 + nameLen + extraLen;
  const raw = buf.subarray(start, start + e.compressedSize);
  if (e.method === 0) return Buffer.from(raw);
  if (e.method === 8) return zlib.inflateRawSync(raw);
  throw new Error(`unsupported compression method ${e.method} for ${name}`);
}

/* ------------------------------------------------------------------ *
 * Binary XML (AXML)
 * ------------------------------------------------------------------ */

/** AXML "varint" length prefix: 1 byte, or 2 bytes with the high bit set. */
function readVarint(buf, pos) {
  const b = buf[pos];
  if (b & 0x80) return { value: ((b & 0x7f) << 8) | buf[pos + 1], next: pos + 2 };
  return { value: b, next: pos + 1 };
}

/** Fraction of a decoded string that is printable ASCII — used only to break ties. */
function textScore(s) {
  if (!s.length) return 0;
  let n = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c === 0x20 || (c >= 0x21 && c < 0x7f)) n++;
  }
  return n / s.length;
}

/**
 * One UTF-16 pool string.
 *
 * Two on-disk encodings exist in the wild and they are mutually exclusive:
 *   (a) AOSP compact form — a 1-or-2 byte varint length, then the characters,
 *       with NO terminator (aapt2's default).
 *   (b) uint16 LE length, then the characters, then a 2-byte NUL terminator
 *       (what several real-world APK producers emit; verified against shipped
 *       APKs from F-Droid).
 * The per-string offset table gives each string's exact byte span, so the two
 * forms are told apart exactly rather than guessed:
 *   span == prefix + 2*len            -> compact
 *   span == 2 + 2*len + 2             -> length-prefixed + terminator
 */
function readPoolString(buf, pos, span, utf8) {
  if (utf8) {
    const chars = readVarint(buf, pos);          // length in UTF-16 characters
    const bytes = readVarint(buf, chars.next);   // length in UTF-8 bytes
    const from = bytes.next;
    return buf.toString('utf8', from, Math.min(from + bytes.value, pos + Math.max(span, 0) || buf.length));
  }
  const compact = readVarint(buf, pos);
  const compactNeed = (compact.next - pos) + 2 * compact.value;
  const u16len = buf.readUInt16LE(pos);
  const prefixedNeed = 2 + 2 * u16len + 2;
  const spanOk = span > 0;
  const isCompact = spanOk && (compactNeed === span || compactNeed + 2 === span);
  const isPrefixed = spanOk && (prefixedNeed === span || prefixedNeed - 2 === span);
  if (isCompact && !isPrefixed) return buf.toString('utf16le', compact.next, compact.next + 2 * compact.value);
  if (isPrefixed && !isCompact) return buf.toString('utf16le', pos + 2, pos + 2 + 2 * u16len);
  // Neither (or both) fit — fall back to whichever decodes to readable text.
  const a = buf.toString('utf16le', compact.next, compact.next + 2 * compact.value);
  const b = buf.toString('utf16le', pos + 2, pos + 2 + 2 * u16len);
  return textScore(b) > textScore(a) ? b : a;
}

function parseStringPool(buf, p, size) {
  const stringCount = buf.readUInt32LE(p + 8);
  const flags = buf.readUInt32LE(p + 16);
  const stringsStart = buf.readUInt32LE(p + 20);
  const stylesStart = buf.readUInt32LE(p + 24);
  const utf8 = (flags & (1 << 8)) !== 0;
  const base = p + stringsStart;
  const poolEnd = p + (stylesStart > 0 ? stylesStart : size);
  const offsets = [];
  for (let i = 0; i < stringCount; i++) offsets.push(buf.readUInt32LE(p + 28 + i * 4));
  const out = [];
  for (let i = 0; i < stringCount; i++) {
    const off = offsets[i];
    const next = i + 1 < stringCount ? offsets[i + 1] : poolEnd - base;
    out.push(readPoolString(buf, base + off, next - off, utf8));
  }
  return out;
}

const TYPE_STRING = 0x03, TYPE_INT_DEC = 0x10, TYPE_INT_HEX = 0x11, TYPE_INT_BOOLEAN = 0x12;

function attrValue(attr, strings) {
  if (attr.type === TYPE_STRING) return strings ? (strings[attr.data] ?? '') : '';
  if (attr.type === TYPE_INT_BOOLEAN) return attr.data !== 0;
  if (attr.type === TYPE_INT_DEC || attr.type === TYPE_INT_HEX) return attr.data >>> 0;
  if (attr.type === 0x01) return attr.data; // @reference — reported raw
  return attr.data;
}

/** Every start-element in an AXML document: { name, attrs: { name: value } }. */
export function parseBinaryXml(buf) {
  if (buf.readUInt16LE(0) !== 0x0003) throw new Error('not a binary XML file');
  const strings = [];
  let pool = strings;
  const elements = [];
  let p = 8;
  while (p + 8 <= buf.length) {
    const type = buf.readUInt16LE(p);
    const size = buf.readUInt32LE(p + 4);
    if (size < 8 || p + size > buf.length) break;
    if (type === 0x0001) {                    // string pool
      const parsed = parseStringPool(buf, p, size);
      strings.length = 0;
      for (const s of parsed) strings.push(s);
      pool = strings;
    } else if (type === 0x0102) {             // start element
      const nameIdx = buf.readUInt32LE(p + 20);
      const attrStart = buf.readUInt16LE(p + 24);
      const attrSize = buf.readUInt16LE(p + 26) || 20;
      const attrCount = buf.readUInt16LE(p + 28);
      const attrs = {};
      const base = p + 16 + attrStart;
      for (let i = 0; i < attrCount; i++) {
        const a = base + i * attrSize;
        const nameIdx2 = buf.readUInt32LE(a + 4);
        const type2 = buf[a + 15];
        const data = buf.readUInt32LE(a + 16);
        const name = pool[nameIdx2] ?? String(nameIdx2);
        attrs[name] = attrValue({ type: type2, data }, pool);
      }
      elements.push({ name: pool[nameIdx] ?? String(nameIdx), attrs });
    }
    p += size;
  }
  return elements;
}

/* ------------------------------------------------------------------ *
 * APK Signing Block
 * ------------------------------------------------------------------ */

/** { id, data }[] of the APK Signing Block, or [] when there is no block. */
export function readSigningBlock(buf) {
  const eocd = findEocd(buf);
  if (eocd < 0) throw new Error('not a ZIP/APK file');
  const cdOffset = buf.readUInt32LE(eocd + 16);
  const magicPos = cdOffset - 16;
  if (magicPos < 24) return [];
  if (buf.toString('ascii', magicPos, magicPos + 16) !== APK_SIG_MAGIC) return [];
  // Layout, verified against shipped APKs:
  //   [uint64 sizeOfBlock][ (uint64 pairLen, uint32 id, value(pairLen-4)) ]*
  //   [uint64 sizeOfBlock][ "APK Sig Block 42" ]
  // sizeOfBlock covers everything after the first size field, i.e. through the
  // magic, so the block starts 8 + sizeOfBlock bytes before the central directory.
  const sizeOfBlock = Number(buf.readBigUInt64LE(magicPos - 8));
  if (!Number.isSafeInteger(sizeOfBlock) || sizeOfBlock < 24) return [];
  const blockStart = cdOffset - 8 - sizeOfBlock;
  if (blockStart < 0 || buf.readBigUInt64LE(blockStart) !== BigInt(sizeOfBlock)) return [];
  const pairs = [];
  let p = blockStart + 8;
  const end = magicPos - 8;
  while (p + 12 <= end) {
    const len = Number(buf.readBigUInt64LE(p));
    if (!Number.isSafeInteger(len) || len < 4) break;   // 0 == end of pairs (signers pad the tail)
    const id = buf.readUInt32LE(p + 8);
    if (p + 8 + len > end) break;
    pairs.push({ id, data: Buffer.from(buf.subarray(p + 12, p + 8 + len)) });
    p += 8 + len;
  }
  return pairs;
}

/**
 * Signed-data -> first certificate (DER) inside one signer blob.
 * v2 starts the signed data at offset 0; v3/v3.1 prefix it with minSdk/maxSdk
 * (and v3.1 more), so the offset is discovered by validating the structure
 * instead of being assumed. A valid candidate must walk exactly to the end of
 * its declared lengths and land on a DER SEQUENCE (0x30).
 */
function firstCertOfSigner(signer) {
  for (const off of [0, 8, 12, 16, 20, 24]) {
    if (off + 4 > signer.length) continue;
    const sdLen = signer.readUInt32LE(off);
    if (sdLen === 0 || off + 4 + sdLen > signer.length) continue;
    const sd = signer.subarray(off + 4, off + 4 + sdLen);
    let q = 0;
    if (q + 4 > sd.length) continue;
    const digLen = sd.readUInt32LE(q); q += 4 + digLen;    // digests
    if (q + 4 > sd.length) continue;
    const certsLen = sd.readUInt32LE(q); q += 4;           // certificates
    if (q + certsLen > sd.length || q + 4 > sd.length) continue;
    const certLen = sd.readUInt32LE(q); q += 4;
    if (certLen < 4 || q + certLen > sd.length) continue;
    const der = Buffer.from(sd.subarray(q, q + certLen));
    if (der[0] !== 0x30) continue;                          // not a DER SEQUENCE
    return der;
  }
  return null;
}

/** Every signer certificate in the block: { scheme, sha256, der, isAndroidDebugKey }. */
export function readSignerCertificates(buf) {
  const out = [];
  for (const pair of readSigningBlock(buf)) {
    if (pair.id !== SIG_ID.V2 && pair.id !== SIG_ID.V3 && pair.id !== SIG_ID.V3_1) continue;
    const data = pair.data;
    if (data.length < 4) continue;
    const signersLen = data.readUInt32LE(0);
    let o = 4;
    const end = Math.min(4 + signersLen, data.length);
    while (o + 4 <= end) {
      const len = data.readUInt32LE(o); o += 4;
      if (o + len > end) break;
      const signer = data.subarray(o, o + len);
      const der = firstCertOfSigner(signer);
      if (der && der.length > 0) {
        out.push({
          scheme: pair.id === SIG_ID.V2 ? 'v2' : pair.id === SIG_ID.V3 ? 'v3' : 'v3.1',
          der,
          sha256: crypto.createHash('sha256').update(der).digest('hex'),
          // The Android debug key's subject CN is literally "Android Debug"; it is
          // embedded in the DER as a printable string, so a byte search is exact here.
          isAndroidDebugKey: der.includes(Buffer.from('Android Debug', 'ascii'))
        });
      }
      o += len;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Public: one call, all the facts the release pipeline needs
 * ------------------------------------------------------------------ */

/**
 * @param {Buffer} buf the APK bytes
 * @returns {{zipMagic:boolean, packageName:string|null, versionCode:number|null,
 *            versionName:string|null, debuggable:boolean|null,
 *            certificates:Array, signed:boolean}}
 */
export function inspectApk(buf) {
  if (!Buffer.isBuffer(buf)) throw new Error('inspectApk expects a Buffer');
  const info = {
    zipMagic: buf.length >= 4 && buf.readUInt32LE(0) === 0x04034b50,
    sizeBytes: buf.length,
    packageName: null,
    versionCode: null,
    versionName: null,
    debuggable: null,
    certificates: [],
    signed: false
  };
  if (!info.zipMagic) return info;

  const manifest = readZipEntry(buf, 'AndroidManifest.xml');
  if (manifest) {
    for (const el of parseBinaryXml(manifest)) {
      if (el.name === 'manifest') {
        info.packageName = el.attrs.package ?? info.packageName;
        info.versionCode = el.attrs.versionCode ?? info.versionCode;
        info.versionName = el.attrs.versionName ?? info.versionName;
      } else if (el.name === 'application') {
        info.debuggable = el.attrs.debuggable !== undefined ? el.attrs.debuggable === true : false;
      }
    }
  }
  info.certificates = readSignerCertificates(buf);
  info.signed = info.certificates.length > 0;
  // v1 (JAR) signing is a separate scheme: it leaves META-INF/*.RSA|*.DSA|*.EC
  // entries and NO APK Signing Block. Reported separately so a v1-only APK is not
  // mistaken for an unsigned one (and so the release gate can demand v2+).
  info.jarSigned = listZipEntries(buf).some((e) => /^META-INF\/[^/]+\.(RSA|DSA|EC)$/i.test(e.name));
  return info;
}

/**
 * CLI: `node tools/apk_inspect.mjs <file.apk> [--json]`
 * Prints the identity facts of an APK. Exit 0 always (it reports, it does not
 * judge — tools/verify_android_release.mjs is the gate).
 */
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const file = process.argv.slice(2).find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('usage: node tools/apk_inspect.mjs <file.apk> [--json]');
    process.exit(2);
  }
  const buf = fs.readFileSync(file);
  const info = inspectApk(buf);
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({
      file, sizeBytes: info.sizeBytes, zipMagic: info.zipMagic,
      packageName: info.packageName, versionCode: info.versionCode,
      versionName: info.versionName, debuggable: info.debuggable,
      signed: info.signed, jarSigned: info.jarSigned,
      sha256: crypto.createHash('sha256').update(buf).digest('hex'),
      certificates: info.certificates.map((c) => ({
        scheme: c.scheme, sha256: c.sha256, isAndroidDebugKey: c.isAndroidDebugKey
      }))
    }, null, 2));
  } else {
    console.log(describeApk(info));
  }
}

/** One-line human summary, used in CI logs and the step summary. */
export function describeApk(info) {
  const signers = info.certificates.length
    ? info.certificates.map((c) => `${c.scheme}:${c.sha256.slice(0, 12)}…${c.isAndroidDebugKey ? ' (ANDROID DEBUG KEY)' : ''}`).join(' ')
    : 'UNSIGNED';
  return `package=${info.packageName || '?'} versionCode=${info.versionCode ?? '?'} ` +
    `versionName=${info.versionName || '?'} debuggable=${info.debuggable} signed=${info.signed}` +
    ` jarSigned=${!!info.jarSigned} signers=[${signers}]`;
}
