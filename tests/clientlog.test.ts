import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  initialGameState,
  parseClientLog,
  parseClientLogLine,
  parseTradeRequest,
  reduceGameState,
  type ClientLogEvent,
  type WhisperEvent,
} from '../src/core/clientlog';

const fixture = (name: string) => readFileSync(join(__dirname, '..', 'fixtures', 'client-log', name), 'utf8');

function byType<T extends ClientLogEvent['type']>(events: ClientLogEvent[], type: T) {
  return events.filter((e): e is ClientLogEvent & { type: T } => e.type === type);
}

describe('Client.txt line parser', () => {
  const events = parseClientLog(fixture('sample-events.txt'));

  it('handles the BOM on the first line', () => {
    expect(events[0]?.type).toBe('whisper');
    expect(events[0]?.timestamp).toBe('2026/12/18 08:29:08');
  });

  it('parses line metadata', () => {
    const ev = events[0]!;
    expect(ev.pid).toBe(14168);
    expect(ev.logLevel).toBe('INFO');
    expect(ev.uptimeMs).toBe(41363328);
    expect(ev.date.getFullYear()).toBe(2026);
    expect(ev.date.getMonth()).toBe(11);
    expect(ev.date.getHours()).toBe(8);
  });

  it('parses the buy-request whisper template', () => {
    const w = events[0] as WhisperEvent;
    expect(w.direction).toBe('from');
    expect(w.player).toBe('OtherPlayer');
    expect(w.trade).toEqual({
      kind: 'item',
      itemText: "Ako's Answer, Barrier Quarterstaff",
      itemName: "Ako's Answer",
      base: 'Barrier Quarterstaff',
      price: 1,
      currency: 'exalted',
      league: 'Conquerors of Wraeclast',
      stashTab: 'Pazar',
      position: { left: 4, top: 1 },
    });
  });

  it('parses ordinary whispers without a trade', () => {
    const whispers = byType(events, 'whisper');
    const plain = whispers.find((w) => w.message === 'u there ?');
    expect(plain?.trade).toBeUndefined();
    const outgoing = whispers.filter((w) => w.direction === 'to');
    expect(outgoing.length).toBeGreaterThan(0);
    expect(outgoing[0]?.message).toBe('This player is AFK.');
  });

  it('parses level ups, deaths and identification', () => {
    const levels = byType(events, 'level_up');
    expect(levels.map((l) => l.level)).toEqual([80, 81, 82, 83, 84, 85]);
    expect(levels[0]).toMatchObject({ character: 'Aiculiccius', characterClass: 'Witchhunter' });
    expect(byType(events, 'death').length).toBeGreaterThanOrEqual(3);
    expect(byType(events, 'death')[0]?.character).toBe('Aiculiccius');
    expect(byType(events, 'items_identified').map((e) => e.count)).toContain(10);
  });

  it('parses trade state, AFK and area joins', () => {
    expect(byType(events, 'trade_accepted').length).toBeGreaterThan(0);
    expect(byType(events, 'trade_cancelled').length).toBeGreaterThan(0);
    const afk = byType(events, 'afk');
    expect(afk.some((a) => a.on && a.autoreply === 'This player is AFK.')).toBe(true);
    expect(afk.some((a) => !a.on)).toBe(true);
    expect(byType(events, 'player_joined')[0]?.player).toBe('OtherPlayer');
    expect(byType(events, 'player_left')[0]?.player).toBe('OtherPlayer');
  });

  it('parses zone generation and scenes, ignoring (null) scenes', () => {
    const zones = byType(events, 'zone_generated');
    expect(zones[0]).toMatchObject({ areaLevel: 65, areaId: 'IncursionHubEndgame', seed: 3855485708 });
    expect(zones.some((z) => z.areaId === 'MapVaalCity' && z.areaLevel === 79)).toBe(true);
    const scenes = byType(events, 'scene').map((s) => s.name);
    expect(scenes).toContain('Vaal City');
    expect(scenes).not.toContain('(null)');
  });

  it('parses Build Planner loads with a Windows path', () => {
    const loads = byType(events, 'build_planner_loaded');
    expect(loads).toHaveLength(6);
    expect(loads[5]).toMatchObject({
      fileName: '9sky_pob-mxtghzum_06.build',
      path: 'C:\\Users\\USER\\OneDrive\\Belgeler\\My Games\\Path of Exile 2\\BuildPlanner\\9sky_pob-mxtghzum_06.build',
    });
  });

  it('ignores noise in the raw tail', () => {
    const raw = fixture('raw-tail.txt');
    const all = parseClientLog(raw);
    const lines = raw.split(/\r?\n/).filter(Boolean).length;
    expect(all.length).toBeLessThan(lines / 3);
    // Every event in the raw tail is one of the known types; NPC dialogue is not.
    expect(all.some((e) => e.type === 'death')).toBe(true);
    expect(byType(all, 'player_joined').every((e) => e.player !== 'Doryani')).toBe(true);
  });

  it('handles CRLF line endings', () => {
    const crlf = fixture('sample-events.txt').replace(/\r?\n/g, '\r\n');
    const a = parseClientLog(crlf);
    const b = parseClientLog(fixture('sample-events.txt'));
    expect(a).toEqual(b);
    const single = parseClientLogLine('2026/12/19 05:18:15 23667125 3ef23181 [INFO Client 15244] : Aiculiccius (Witchhunter) is now level 80\r');
    expect(single).toMatchObject({ type: 'level_up', level: 80 });
  });

  it('does not treat chat or NPC lines as system events', () => {
    const lines = [
      '2026/12/20 12:00:00 1 abc [INFO Client 1] #Spammer: Aiculiccius has been slain.',
      '2026/12/20 12:00:00 1 abc [INFO Client 1] $Trader: WTB stuff : 5 Items identified',
      '2026/12/20 12:00:00 1 abc [INFO Client 1] Doryani: Quickly.',
      '2026/12/20 12:00:00 1 abc [INFO Client 1] : 5 Death Crystals remaining',
      'garbage line',
      '',
    ];
    for (const l of lines) expect(parseClientLogLine(l)).toBeNull();
  });

  it('parses singular identification and guild-tagged whispers', () => {
    expect(parseClientLogLine('2026/12/20 12:00:00 1 abc [INFO Client 1] : 1 Item identified')).toMatchObject({
      type: 'items_identified',
      count: 1,
    });
    const w = parseClientLogLine('2026/12/20 12:00:00 1 abc [INFO Client 1] @From <ICE> OtherPlayer: hello') as WhisperEvent;
    expect(w).toMatchObject({ type: 'whisper', guildTag: 'ICE', player: 'OtherPlayer', message: 'hello' });
  });
});

describe('trade request templates', () => {
  it('parses a template without stash info', () => {
    expect(parseTradeRequest('Hi, I would like to buy your Grand Mana Flask listed for 3 chaos in Standard')).toMatchObject({
      kind: 'item',
      base: 'Grand Mana Flask',
      price: 3,
      currency: 'chaos',
      league: 'Standard',
    });
  });

  it('parses a template with trailing buyer text and decimal price', () => {
    expect(
      parseTradeRequest(
        'Hi, I would like to buy your Doom Song, Siphoning Wand listed for 1.5 divine in Hardcore Conquerors of Wraeclast (stash tab "~price 2 divine"; position: left 12, top 3) offer 1 div?',
      ),
    ).toMatchObject({
      itemName: 'Doom Song',
      base: 'Siphoning Wand',
      price: 1.5,
      currency: 'divine',
      league: 'Hardcore Conquerors of Wraeclast',
      stashTab: '~price 2 divine',
      position: { left: 12, top: 3 },
      extra: 'offer 1 div?',
    });
  });

  it('parses the bulk exchange template (provisional)', () => {
    expect(parseTradeRequest("Hi, I'd like to buy your 10 Divine Orb for my 1500 Exalted Orb in Standard.")).toEqual({
      kind: 'bulk',
      wantAmount: 10,
      wantItem: 'Divine Orb',
      offerAmount: 1500,
      offerItem: 'Exalted Orb',
      league: 'Standard',
    });
  });

  it('ignores ordinary chat', () => {
    expect(parseTradeRequest('Thank you! Have a nice day and good luck!')).toBeUndefined();
  });
});

describe('game state reducer', () => {
  it('folds the sample log into a current state', () => {
    const state = parseClientLog(fixture('sample-events.txt')).reduce(reduceGameState, initialGameState());
    expect(state).toMatchObject({
      character: 'Aiculiccius',
      characterClass: 'Witchhunter',
      level: 85,
      afk: false,
      buildPlannerDir: 'C:\\Users\\USER\\OneDrive\\Belgeler\\My Games\\Path of Exile 2\\BuildPlanner',
    });
    expect(state.activeBuildPath).toMatch(/_06\.build$/);
    expect(state.deaths).toBeGreaterThan(0);
    expect(state.areaId).toBeDefined();
  });
});
