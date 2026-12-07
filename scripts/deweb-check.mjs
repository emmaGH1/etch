import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(dirname(fileURLToPath(import.meta.url))), 'dist');
const errors = [], files = [];
function walk(dir) { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.isFile()) files.push(p); else errors.push(`Unsupported entry: ${p}`); } }
if (!existsSync(root)) errors.push('dist/ missing'); else walk(root);
const index = join(root, 'index.html');
if (!existsSync(index)) errors.push('dist/index.html missing');
let total = 0, largest = null;
for (const f of files) { const size = statSync(f).size; total += size; if (!largest || size > largest.size) largest = { f, size }; if (size >= 8808038) errors.push(`File too large: ${relative(root, f)} (${size})`); }
if (total >= 1572864) errors.push(`Total too large: ${total}`);
if (existsSync(index)) {
  const html = readFileSync(index, 'utf8');
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) if (!m[1].startsWith('./') && !m[1].startsWith('#') && !m[1].startsWith('data:')) errors.push(`Non-relative asset: ${m[1]}`);
}
for (const f of files) {
  const rel = relative(root, f).replaceAll('\\', '/');
  if (f === index || /^assets\/[^/]+\.css$/i.test(rel)) {
    const text = readFileSync(f, 'utf8').replaceAll('http://www.w3.org/2000/svg', '');
    if (/https?:\/\/|\/\//i.test(text)) errors.push(`External URL in ${rel}`);
    if (/url\(\s*["']?\/(?!\/)/i.test(text)) errors.push(`Root-relative CSS URL in ${rel}`);
  }
  if (/^assets\/[^/]+\.js$/i.test(rel)) {
    const text = readFileSync(f, 'utf8');
    for (const m of text.matchAll(/https?:\/\/[^\s"'`<>\\)\]}]+/gi)) {
      const value = m[0];
      if (/^https?:\/\/www\.w3\.org\//i.test(value)) continue;
      try { const u = new URL(value); if (!['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'].includes(u.origin) || u.username || u.password) throw Error(); }
      catch { errors.push(`Unexpected URL in ${rel}: ${value}`); }
    }
    for (const m of text.matchAll(/(["'`])\/\/[a-z0-9][a-z0-9.-]*\.[a-z]{2,}[^\s"'`<>]*\1/gi)) {
      errors.push(`Protocol-relative URL in ${rel}: ${m[0]}`);
    }
  }
}
const manifest = files.map(f => {
  const bytes = readFileSync(f);
  return { path: relative(root, f).replaceAll('\\', '/'), sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length, chunks: Math.ceil(bytes.length / 24000) };
}).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
const chunks = manifest.reduce((n, file) => n + file.chunks, 0);
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ pass: !errors.length, totalBytes: total, totalChunks: chunks, manifest, errors }, null, 2));
} else {
  console.log(`DeWEB §7: ${errors.length ? 'FAIL' : 'PASS'}\nTotal: ${total} bytes · ${files.length} files\nLargest: ${largest ? `${relative(root, largest.f)} (${largest.size} bytes)` : 'none'}\nRelative paths: ${errors.some(e => e.startsWith('Non-relative')) ? 'FAIL' : 'checked'}\nRPC allowlist: https://rpc.xlayer.tech, https://xlayerrpc.okx.com\n\nTapeKit SHA-256 Publish Manifest\nsha256  bytes  chunks(<=24000B)  relPath`);
  for (const f of manifest) console.log(`${f.sha256}  ${f.bytes}  ${f.chunks}  ${f.path}`);
  console.log(`Total SiteRegistry.putFile / appendChunk chunks: ${chunks}`);
  for (const e of errors) console.error(`FAIL: ${e}`);
}
process.exitCode = errors.length ? 1 : 0;
