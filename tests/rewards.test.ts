import {it,expect} from 'vitest';
import {cost} from '../src/shared/rewards';
import {catalogue,locate,alternatives} from '../src/core/market/recognition';
import raw from '../src/core/market/signatures.json';
import {label} from '../src/core/market/stacks';
import numbers from '../src/core/market/numbers.json';

it('converts the full stack without inventing absent prices',()=>{
  expect(cost(.005,2,.05)?.chaos).toBeCloseTo(.2);
  expect(cost(.05,20,.05)).toEqual({divine:1,chaos:20});
  expect(cost(1,2,undefined)?.chaos).toBeUndefined();
  expect(cost(undefined,2,.05)).toBeUndefined();
  expect(cost(.2,1.5,.05)).toBeUndefined();
});
it('excludes blank frames and invalid dimensions',async()=>{
  expect(await locate(Buffer.alloc(400*320*4),400,320)).toEqual([]);
  expect(await locate(Buffer.alloc(12),640,480)).toEqual([]);
});
it('finds an orb and offers all tiers using the same artwork',async()=>{
  const w=480,h=800,img=Buffer.alloc(w*h*4);
  const orb=raw.find(o=>o.ids.some(i=>i.id==='exalted'))!;
  const rgb=Buffer.from(orb.rgb,'base64');
  for(let y=0;y<40;y++)for(let x=0;x<40;x++){
    const p=3*(Math.floor(y/4)*10+Math.floor(x/4));
    for(let k=0;k<3;k++)img[((y+120)*w+90+x)*4+k]=rgb[p+2-k]!;
  }
  const hits=await locate(img,w,h);
  expect(hits.length).toBe(1);
  expect(alternatives(hits[0]!).map(o=>o.id)).toContain('perfect-exalted-orb');
  expect(catalogue.find(i=>i.id==='omen-of-greater-exaltation')?.cat).toBe('Ritual');
});
it('reads stack labels without inferring hidden quantities',()=>{
  const b=Buffer.alloc(52*52*4);
  const hit={size:52,x:0,y:0,score:1,index:0};
  expect(label(b,52,hit)).toMatchObject({count:1,uncertain:true});
  const template=numbers.find(t=>t.n===20)!;
  for(const p of template.p){
    const n=4*((Math.floor(p/32)+2)*52+4+p%32);
    b.fill(255,n,n+3);
  }
  expect(label(b,52,hit).count).toBe(20);
});
