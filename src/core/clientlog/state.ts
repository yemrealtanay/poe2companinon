import type { ClientLogEvent } from './events';

/** A compact picture of "where the player is now", folded from log events. */
export interface GameState {
  lastDeath?: {at:string;zone:string;character:string};
  character?: string;
  characterClass?: string;
  level?: number;
  areaId?: string;
  areaLevel?: number;
  zoneName?: string;
  afk: boolean;
  deaths: number;
  /** Path of the Build Planner file the game loaded most recently. */
  activeBuildPath?: string;
  /** Build Planner folder inferred from the log (useful when Documents is redirected). */
  buildPlannerDir?: string;
  lastEventAt?: string;
}

export function initialGameState(): GameState {
  return { afk: false, deaths: 0 };
}

/** Pure reducer: returns a new state for one event. */
export function reduceGameState(state: GameState, ev: ClientLogEvent): GameState {
  const next: GameState = { ...state, lastEventAt: ev.timestamp };
  switch (ev.type) {
    case 'level_up':
      next.character = ev.character;
      next.characterClass = ev.characterClass;
      next.level = ev.level;
      break;
    case 'zone_generated':
      delete next.zoneName;
      next.areaId = ev.areaId;
      next.areaLevel = ev.areaLevel;
      break;
    case 'scene':
      next.zoneName = ev.name;
      break;
    case 'death':
      next.character ??= ev.character;
      next.lastDeath = { at:ev.timestamp, zone:state.zoneName ?? state.areaId ?? '—', character:ev.character };
      next.deaths = state.deaths + 1;
      break;
    case 'afk':
      next.afk = ev.on;
      break;
    case 'build_planner_loaded': {
      next.activeBuildPath = ev.path;
      const idx = ev.path.lastIndexOf('\\');
      if (idx > 0) next.buildPlannerDir = ev.path.slice(0, idx);
      break;
    }
    default:
      break;
  }
  return next;
}
