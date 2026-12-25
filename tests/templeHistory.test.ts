import {it,expect} from 'vitest';
import {parseMods,differences,saveEntry,loadHistory,type Entry} from '../src/shared/templeHistory';
const a:Entry={board:{76:'Path',67:'Path',58:'Garrison',59:'Commander'},blocked:[],tiers:{58:2},mods:{1:11},time:1};
it('separates inaccessible tiles from removed tiles and records upgrades',()=>{
 const d=differences(a,{...a,board:{76:'Path',67:'Path',58:'Garrison',75:'Vault'},blocked:['67-76'],tiers:{58:3}});
 expect(d.changed).toEqual([58,59,75]);expect(d.cut).toEqual([58,67]);
 expect(d.closed).toHaveLength(2)
});
it('does not invent a percentage from ambiguous OCR',()=>{
 expect(parseMods('MONSTERS GRANT 60% INCREASED EXPERIENCE\nRARE MONSTERS HAVE 4500 INCREASED EFFECTIVENESS\nCHESTS HAVE 39% MORE ITEM RARITY')).toEqual({1:60,7:39})
});
it('limits history and merges only consecutive equivalent observations',()=>{
 expect(saveEntry([a],{...a,time:2})).toHaveLength(1);
 expect(saveEntry([a],{...a,time:2,mods:{1:60}})).toHaveLength(2);
 expect(saveEntry(Array(30).fill(a),{...a,time:2,mods:{1:60}})).toHaveLength(30);
 expect(loadHistory('bad')).toEqual([]);
 expect(loadHistory(JSON.stringify([a]))).toEqual([a]);
});
