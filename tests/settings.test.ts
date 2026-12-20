import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SecretStorageUnavailableError, SettingsStore, type SecretCodec } from '../src/core/settings/store';
import { NullAdvisor } from '../src/core/ai/advisor';

const fakeCodec = (available = true): SecretCodec => ({
  isAvailable: () => available,
  encrypt: (s) => Buffer.from([...Buffer.from(s, 'utf8')].map((b) => b ^ 0x5a)),
  decrypt: (b) => Buffer.from([...b].map((x) => x ^ 0x5a)).toString('utf8'),
});

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'settings-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('SettingsStore', () => {
  it('starts from defaults and persists updates', async () => {
    const file = join(dir, 'sub', 'settings.json');
    const s = new SettingsStore(file, fakeCodec());
    expect(await s.load()).toEqual(DEFAULT_SETTINGS);
    await s.update({ league: 'Conquerors of Wraeclast', overlay: { clickThrough: true } });
    const again = new SettingsStore(file, fakeCodec());
    const loaded = await again.load();
    expect(loaded.league).toBe('Conquerors of Wraeclast');
    expect(loaded.overlay).toEqual({ ...DEFAULT_SETTINGS.overlay, clickThrough: true });
  });

  it('ignores corrupt or invalid values', async () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, JSON.stringify({ league: 42, overlay: { opacity: 7, hotkey: '' } }));
    const s = await new SettingsStore(file, fakeCodec()).load();
    expect(s).toEqual(DEFAULT_SETTINGS);
    writeFileSync(file, '{not json');
    expect(await new SettingsStore(file, fakeCodec()).load()).toEqual(DEFAULT_SETTINGS);
  });

  it('stores the API key only in encrypted form and never exposes it publicly', async () => {
    const file = join(dir, 'settings.json');
    const s = new SettingsStore(file, fakeCodec());
    await s.load();
    await s.setApiKey('  sk-test-secret  ');
    const onDisk = readFileSync(file, 'utf8');
    expect(onDisk).not.toContain('sk-test-secret');
    expect(s.getApiKey()).toBe('sk-test-secret');
    const pub = s.getPublic();
    expect(pub.hasApiKey).toBe(true);
    expect(JSON.stringify(pub)).not.toContain('apiKeyEncrypted');
    // A settings update must not drop the key.
    await s.update({ league: 'Standard' });
    expect(s.getApiKey()).toBe('sk-test-secret');
    await s.clearApiKey();
    expect(s.getPublic().hasApiKey).toBe(false);
  });

  it('refuses to store the key without OS secret storage', async () => {
    const s = new SettingsStore(join(dir, 'settings.json'), fakeCodec(false));
    await s.load();
    await expect(s.setApiKey('sk-x')).rejects.toBeInstanceOf(SecretStorageUnavailableError);
    expect(s.getPublic()).toMatchObject({ hasApiKey: false, secretStorageAvailable: false });
  });
});

describe('AI boundary', () => {
  it('ships a no-op advisor in Faz 0', async () => {
    const a = new NullAdvisor();
    expect(a.available).toBe(false);
    expect((await a.evaluateItem()).verdict).toBe('unknown');
  });
});
