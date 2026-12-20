import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without types
import { sectionFor } from '../scripts/release-notes.mjs';

const root = join(__dirname, '..');

describe('versioning', () => {
  it('has release notes in CHANGELOG.md for the version in package.json', () => {
    const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version as string;
    const notes = sectionFor(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), `v${version}`) as string | undefined;
    expect(notes, `CHANGELOG.md needs a "## [${version}]" section`).toBeTruthy();
    expect(notes).not.toMatch(/^## /m);
  });

  it('cuts one section out of a changelog', () => {
    const md = '# X\n\n## [Yayınlanmadı]\n\n## [0.3.0] - 2027-01-01\n- c\n\n## [0.2.0] - 2026-12-20\n- b\n';
    expect(sectionFor(md, 'v0.3.0')).toBe('- c');
    expect(sectionFor(md, '0.2.0')).toBe('- b');
    expect(sectionFor(md, 'v0.2.1')).toBeUndefined();
  });

  it('uses fixed asset names that the updater and the download page rely on', () => {
    const yml = readFileSync(join(root, 'electron-builder.yml'), 'utf8');
    expect(yml).toContain('artifactName: PoE2-Companion-Setup.${ext}');
    expect(yml).toContain('artifactName: PoE2-Companion-Portable.${ext}');
    expect(yml).toMatch(/provider: github/);
    const release = readFileSync(join(root, '.github', 'workflows', 'release.yml'), 'utf8');
    for (const f of ['PoE2-Companion-Setup.exe', 'latest.yml', 'PoE2-Companion-Portable.exe', 'poe2-companion.mcpb']) expect(release).toContain(f);
  });
});
