import {expect,it} from 'vitest';
import {connected,coord,neighbours,plan,readCards,readMap,type Board} from '../src/shared/temple';
const board:Board={76:'Path',67:'Path',58:'Garrison',49:'Commander',0:'Path',1:'Smithy'};
it('does not wrap across rows or jump gaps',()=>{
 expect(neighbours(8)).not.toContain(9);
 expect(coord(76)).toBe('I5');
 expect([...connected(board,new Set(['58-67']))]).toEqual([76,67]);
 expect(plan(board,new Set(),['GolemWorks']).some(o=>o.via===1)).toBe(false);
});
it('prefers a supported interaction and excludes occupied and restricted neighbours',()=>{
 const cards=['Armoury','Armoury','Path'];
 const options=plan(board,new Set(),cards);
 expect(options[0]).toMatchObject({card:'Armoury',via:58,pair:true});
 expect(options.every(o=>!board[o.at])).toBe(true);
 expect(plan({...board,56:'RewardTablet'},new Set(),cards).some(o=>o.at===57)).toBe(false);
 expect(plan(board,new Set(),[])).toEqual([]);
 expect(plan({},new Set(),cards)).toEqual([]);
});
it('does not invent cards or rooms on a blank capture',()=>{
 const f={w:500,h:300,data:new Uint8Array(500*300*4)};
 expect(readMap(f)).toBeUndefined();
 expect(readCards(f,50,50,60,60)).toEqual([]);
});
it('finds the smaller board below the console header with the card panel open',()=>{
 const w=1600,h=900,data=new Uint8Array(w*h*4);
 for(const i of [0,7,12,14,18,27,30,35,38,50,51,60,61,70]){
  const x=800+43.2*(i%9-Math.floor(i/9)),y=137+37*(i%9+Math.floor(i/9));
  for(let a=-35;a<=35;a++)for(let b=-31;b<=31;b++){
   if(Math.abs(Math.abs(a)+Math.abs(b)/.857-33)<2)
    data.set([130,108,64,255],4*(Math.round(y+b)*w+Math.round(x+a)));
  }
 }
 const map=readMap({w,h,data});
 expect(map?.D).toBeGreaterThan(42);
 expect(map?.D).toBeLessThan(45);
 expect(map?.X).toBeCloseTo(800,-1);
});
