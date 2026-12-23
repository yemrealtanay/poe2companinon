// Offline fallback only. Use the game's league_selected when available.
export const FALLBACK_LEAGUE = 'Conquerors of Wraeclast';
export const fallbackLeagues = [FALLBACK_LEAGUE, 'HC '+FALLBACK_LEAGUE, 'Standard', 'Hardcore'];

export function selectedLeague(ini:string):string|undefined {
  const name = /^[ \t]*league_selected[ \t]*=[ \t]*([^\r\n]+)$/im.exec(ini)?.[1]?.trim();
  return name && name.length <= 100 && !/[\\/?#]/.test(name) ? name : undefined;
}

export function currentLeague(game:string|undefined, leagues:string[]):string {
  const names=leagues.length ? leagues : fallbackLeagues;
  const match=names.find(n=>n.toLowerCase()===game?.toLowerCase());
  if (match) return match;
  if (!leagues.length && game) return game;
  return names.find(n=>!/^(?:Standard$|Hardcore$|HC |SSF |Ruthless )/i.test(n)) ?? names[0] ?? FALLBACK_LEAGUE;
}
