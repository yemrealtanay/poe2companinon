/**
 * Typed events extracted from Path of Exile 2's Client.txt.
 *
 * Every event carries the original line's timestamp, log level and client
 * process id so later phases can group events per game session.
 */

export interface LineMeta {
  /** Local time as written in the log, `YYYY/MM/DD HH:MM:SS`. */
  timestamp: string;
  /** Parsed local time (the log has no timezone; treat as local). */
  date: Date;
  /** Milliseconds since client start (second numeric column). */
  uptimeMs: number;
  logLevel: string;
  pid: number;
}

export interface ZoneGeneratedEvent extends LineMeta {
  type: 'zone_generated';
  areaLevel: number;
  /** Internal area id, e.g. `MapVaalCity`, `HideoutFelled`. */
  areaId: string;
  seed: number;
}

export interface SceneEvent extends LineMeta {
  type: 'scene';
  /** Readable zone name, e.g. `Vaal City`. */
  name: string;
}

export interface LevelUpEvent extends LineMeta {
  type: 'level_up';
  character: string;
  characterClass: string;
  level: number;
}

export interface DeathEvent extends LineMeta {
  type: 'death';
  character: string;
}

export interface ItemsIdentifiedEvent extends LineMeta {
  type: 'items_identified';
  count: number;
}

/** Parsed "Hi, I would like to buy your …" trade template. */
export interface TradeRequest {
  kind: 'item';
  /** Full item text as written, e.g. `Ako's Answer, Barrier Quarterstaff`. */
  itemText: string;
  /** Item name (unique/rare name) when the text has the `Name, Base` form. */
  itemName?: string;
  /** Base type, e.g. `Barrier Quarterstaff`. For normal/magic items this is the whole text. */
  base?: string;
  price?: number;
  currency?: string;
  league: string;
  stashTab?: string;
  position?: { left: number; top: number };
  /** Anything the buyer wrote after the template. */
  extra?: string;
}

/** Parsed bulk currency-exchange whisper: "Hi, I'd like to buy your 10 X for my 50 Y in League." */
export interface BulkTradeRequest {
  kind: 'bulk';
  wantAmount: number;
  wantItem: string;
  offerAmount: number;
  offerItem: string;
  league: string;
  extra?: string;
}

export interface WhisperEvent extends LineMeta {
  type: 'whisper';
  direction: 'from' | 'to';
  /** Other player's character name (guild tag stripped). */
  player: string;
  guildTag?: string;
  message: string;
  trade?: TradeRequest | BulkTradeRequest;
}

export interface TradeStateEvent extends LineMeta {
  type: 'trade_accepted' | 'trade_cancelled';
}

export interface AfkEvent extends LineMeta {
  type: 'afk';
  on: boolean;
  autoreply?: string;
}

export interface PlayerAreaEvent extends LineMeta {
  type: 'player_joined' | 'player_left';
  player: string;
}

export interface BuildPlannerLoadedEvent extends LineMeta {
  type: 'build_planner_loaded';
  /** Path as written after `file:` (forward slashes). */
  rawPath: string;
  /** Path with native-looking Windows separators, e.g. `C:\Users\…\x.build`. */
  path: string;
  fileName: string;
}

export type ClientLogEvent =
  | ZoneGeneratedEvent
  | SceneEvent
  | LevelUpEvent
  | DeathEvent
  | ItemsIdentifiedEvent
  | WhisperEvent
  | TradeStateEvent
  | AfkEvent
  | PlayerAreaEvent
  | BuildPlannerLoadedEvent;

export type ClientLogEventType = ClientLogEvent['type'];
