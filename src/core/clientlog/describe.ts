import type { ClientLogEvent } from './events';

/** One-line Turkish description of an event for the overlay's activity list. */
export function describeEvent(ev: ClientLogEvent): string {
  switch (ev.type) {
    case 'zone_generated':
      return `Bölge: ${ev.areaId} (seviye ${ev.areaLevel})`;
    case 'scene':
      return `Sahne: ${ev.name}`;
    case 'level_up':
      return `${ev.character} (${ev.characterClass}) seviye ${ev.level} oldu`;
    case 'death':
      return `${ev.character} öldü`;
    case 'items_identified':
      return `${ev.count} eşya tanımlandı`;
    case 'whisper': {
      const dir = ev.direction === 'from' ? '←' : '→';
      if (ev.trade?.kind === 'item') {
        const price = ev.trade.price !== undefined ? ` — ${ev.trade.price} ${ev.trade.currency}` : '';
        return `${dir} ${ev.player}: satın alma isteği: ${ev.trade.itemText}${price}`;
      }
      if (ev.trade?.kind === 'bulk') {
        return `${dir} ${ev.player}: ${ev.trade.wantAmount} ${ev.trade.wantItem} ↔ ${ev.trade.offerAmount} ${ev.trade.offerItem}`;
      }
      return `${dir} ${ev.player}: ${ev.message}`;
    }
    case 'trade_accepted':
      return 'Takas kabul edildi';
    case 'trade_cancelled':
      return 'Takas iptal edildi';
    case 'afk':
      return ev.on ? 'AFK açıldı' : 'AFK kapandı';
    case 'player_joined':
      return `${ev.player} bölgeye girdi`;
    case 'player_left':
      return `${ev.player} bölgeden çıktı`;
    case 'build_planner_loaded':
      return `Build planı yüklendi: ${ev.fileName}`;
  }
}
