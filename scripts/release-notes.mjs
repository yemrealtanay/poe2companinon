// Prints the release notes for a tag: its section of CHANGELOG.md plus the
// download/install lines. Usage: node scripts/release-notes.mjs v0.2.0
import { readFileSync } from 'node:fs';

export function sectionFor(changelog, version) {
  const v = version.replace(/^v/, '');
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => new RegExp(`^## \\[?${v.replace(/\./g, '\\.')}\\]?(\\s|$)`).test(l));
  if (start < 0) return undefined;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
}

const INSTALL = `### İndir / Downloads
- **PoE2-Companion-Setup.exe** — kurulum; yeni sürümleri uygulama içinden indirip kurar (önerilen).
- **PoE2-Companion-Portable.exe** — kurulumsuz tek dosya; o da yeni sürümü uygulama içinden alır.
- **poe2-companion.mcpb** — Claude Desktop eklentisi (Claude Desktop → Settings → Extensions → Advanced settings → Install Extension…).

Unsigned Windows builds. Review the source before installing. / Windows sürümleri imzasızdır. Kurmadan önce kaynağı kontrol et.
English guide https://yemrealtanay.github.io/poe2companinon/en.html
Kurulum rehberi: https://yemrealtanay.github.io/poe2companinon/

This product isn't affiliated with or endorsed by Grinding Gear Games in any way.`;

if (process.argv[1]?.endsWith('release-notes.mjs')) {
  const tag = process.argv[2];
  if (!tag) {
    console.error('usage: node scripts/release-notes.mjs vX.Y.Z');
    process.exit(2);
  }
  const body = sectionFor(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), tag);
  if (!body) {
    console.error(`CHANGELOG.md has no section for ${tag}`);
    process.exit(1);
  }
  process.stdout.write(`${body}\n\n${INSTALL}\n`);
}
