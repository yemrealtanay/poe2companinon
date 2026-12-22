import type { Trade2SearchClient } from './trade2';
import { readOffer } from './offers';
import { tradeQuery, type CheckResult, type SearchSpec } from '../../shared/upgrades';

export async function checkSlot(trade: Pick<Trade2SearchClient,'search'|'fetch'>, league:string, spec:SearchSpec): Promise<CheckResult> {
  const response = await trade.search(league, tradeQuery(spec));
  if (!response.id || !Number.isFinite(response.total)) throw new Error('Trade yanıtı doğrulanamadı.');
  const result:CheckResult = {id:response.id,count:response.total,offers:[]};
  if (response.result.length) {
    const listings = await trade.fetch(response.id, response.result.slice(0,5));
    for (const listing of listings) {
      const offer = readOffer(listing, spec);
      if (offer) result.offers.push(offer);
    }
    const price = listings[0]?.listing.price;
    if (price && price.currency===spec.currency && price.amount>0 && price.amount<=spec.max)
      result.first = price.amount;
  }
  return result;
}
