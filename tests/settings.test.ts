import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SecretStorageUnavailableError, SettingsStore, type SecretCodec } from '../src/core/settings/store';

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

describe('SettingsStore (Faz 1 fields)', () => {
  it('validates AI settings and keeps usage out of patches', async () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, JSON.stringify({ ai: { model: 'gpt-x', effort: 'max' }, autoPrice: 'yes' }));
    const s = new SettingsStore(file, fakeCodec());
    const loaded = await s.load();
    expect(loaded.ai).toEqual(DEFAULT_SETTINGS.ai);
    expect(loaded.autoPrice).toBe(true);
    expect(loaded.levelReminders).toBe(true);
    await s.update({ levelReminders: false });
    expect(s.get().levelReminders).toBe(false);
    await s.update({ levelReminders: true });
    await s.update({ ai: { model: 'claude-haiku-5-5' }, overlay: { itemHotkey: 'Alt+F' } });
    expect(s.get().ai).toEqual({ model: 'claude-haiku-5-5', effort: 'medium' });
    expect(s.get().overlay.itemHotkey).toBe('Alt+F');
    // usage cannot be overwritten through update()
    await s.update({ aiUsage: { month: '2026-12', usd: 999, calls: 1, inputTokens: 0, outputTokens: 0 } } as never);
    expect(s.get().aiUsage.usd).toBe(0);
  });

  it('accumulates monthly AI usage and resets on a new month', async () => {
    const s = new SettingsStore(join(dir, 'settings.json'), fakeCodec());
    await s.load();
    await s.addAiUsage({ usd: 0.02, inputTokens: 3000, outputTokens: 500 }, new Date('2026-12-20T10:00:00Z'));
    const u = await s.addAiUsage({ usd: 0.03, inputTokens: 1000, outputTokens: 200 }, new Date('2026-12-21T10:00:00Z'));
    expect(u).toMatchObject({ month: '2026-12', calls: 2, inputTokens: 4000, outputTokens: 700 });
    expect(u.usd).toBeCloseTo(0.05);
    const jan = await s.addAiUsage({ usd: 0.01, inputTokens: 1, outputTokens: 1 }, new Date('2027-01-01T00:00:01Z'));
    expect(jan).toMatchObject({ month: '2027-01', calls: 1 });
    const again = new SettingsStore(join(dir, 'settings.json'), fakeCodec());
    expect((await again.load()).aiUsage.month).toBe('2027-01');
  });
});

describe('SettingsStore (overlay size and position)', () => {
  it('keeps size, zoom and mini mode in range, and forgets the position on null', async () => {
    const file = join(dir, 'settings.json');
    writeFileSync(file, JSON.stringify({ overlay: { width: 5000, height: 100, zoom: 3, collapsed: 'yes', x: 'a', y: 10 } }));
    const s = new SettingsStore(file, fakeCodec());
    const loaded = await s.load();
    expect(loaded.overlay).toMatchObject({ width: 420, height: 720, zoom: 1, collapsed: false });
    expect(loaded.overlay.clickThroughHotkey).toBe('CommandOrControl+Shift+X');
    await s.update({ overlay: { clickThroughHotkey: 'Alt+Shift+X' } });
    expect(s.get().overlay.clickThroughHotkey).toBe('Alt+Shift+X');
    expect(loaded.overlay.x).toBeUndefined();

    await s.update({ overlay: { width: 340, height: 560, zoom: 0.9, collapsed: true, x: 1200, y: 30 } });
    expect(s.get().overlay).toMatchObject({ width: 340, height: 560, zoom: 0.9, collapsed: true, x: 1200, y: 30 });
    await s.update({ overlay: { opacity: 0.8 } });
    expect(s.get().overlay).toMatchObject({ x: 1200, y: 30 });
    await s.update({ overlay: { x: null, y: null } });
    expect(s.get().overlay.x).toBeUndefined();
    expect(s.get().overlay.y).toBeUndefined();
  });
});
it('keeps provider keys isolated across migration, restart and deletion', async () => {
  const path = join(dir, 'providers.json');
  const settings = new SettingsStore(path, fakeCodec());
  await settings.setApiKey('sk-ant-test');
  await settings.update({ ai: { model: 'gpt-5-mini' } });
  expect(settings.getApiKey()).toBeUndefined();
  await expect(settings.setApiKey('sk-ant-wrong')).rejects.toThrow();
  await settings.setApiKey('sk-proj-example');
  const next = new SettingsStore(path, fakeCodec());
  await next.load();
  expect(next.getApiKey()).toBe('sk-proj-example');
  expect(JSON.stringify(next.getPublic())).not.toContain('Encrypted');
  await next.clearApiKey();
  expect(next.getApiKey()).toBeUndefined();
  await next.update({ ai: { model: 'claude-opus-5-5' } });
  expect(next.getApiKey()).toBe('sk-ant-test');
});

it('keeps language and migrates the legacy item shortcut only once', async () => {
  const file=join(dir,'legacy.json');
  writeFileSync(file,JSON.stringify({overlay:{itemHotkey:'Alt+D'}}));
  const store=new SettingsStore(file,fakeCodec());
  expect((await store.load()).overlay.itemHotkey).toBe('F8');
  await store.update({language:'en',overlay:{itemHotkey:'Alt+D'}});
  const loaded=await new SettingsStore(file,fakeCodec()).load();
  expect(loaded.language).toBe('en');
  expect(loaded.overlay.itemHotkey).toBe('Alt+D');
});
it('preserves an existing custom shortcut when upgrading',async()=>{
  const file=join(dir,'custom.json');
  writeFileSync(file,JSON.stringify({overlay:{itemHotkey:'F7'}}));
  expect((await new SettingsStore(file,fakeCodec()).load()).overlay.itemHotkey).toBe('F7');
});

it('migrates legacy Standard to Auto but remembers a new manual Standard selection',async()=>{
  const file=join(dir,'league.json');
  writeFileSync(file,JSON.stringify({league:'Standard'}));
  const store=new SettingsStore(file,fakeCodec());
  expect(await store.load()).toMatchObject({league:'Conquerors of Wraeclast',autoLeague:true});
  await store.update({league:'Standard',autoLeague:false});
  expect(await new SettingsStore(file,fakeCodec()).load()).toMatchObject({league:'Standard',autoLeague:false});
});
