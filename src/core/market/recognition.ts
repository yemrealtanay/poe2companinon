export {label} from './stacks';
import raw from './signatures.json';

// 10x10 local colour fingerprints. Ignore the stack label and tier badge.
export const catalogue=raw.flatMap(o=>o.ids);
const samples=raw.map(o=>Buffer.from(o.rgb,'base64'));
const active=Array.from({length:100},(_,i)=>i).filter(i=>!(i<30&&i%10<5)&&!(i>=80&&i%10>=6));
const gray=(p:Uint8Array,i:number)=> (p[3*i]!+2*p[3*i+1]!+p[3*i+2]!)/4;
let seed=18;
const pick=()=>active[(seed=(Math.imul(seed,1664525)+1013904223)>>>0)%active.length]!;
const tables=Array.from({length:6},()=>{
  const pairs=Array.from({length:11},()=>[pick(),pick()] as const);
  const hash=(p:Uint8Array)=>{
    let key=0;
    for(const [a,b] of pairs)key=2*key+Number(gray(p,a)>gray(p,b)+4);
    return key;
  };
  const buckets=new Map<number,number[]>();
  samples.forEach((s,i)=>{
    const k=hash(s);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k)!.push(i);
  });
  return {hash,buckets};
});
function similarity(a:Uint8Array,b:Uint8Array){
  let ab=0,aa=0,bb=0,sa=0,sb=0;
  for(const i of active)for(let j=i*3;j<i*3+3;j++){
    const x=a[j]!,y=b[j]!;
    sa+=x;sb+=y;ab+=x*y;aa+=x*x;bb+=y*y;
  }
  const n=active.length*3;
  return (ab-sa*sb/n)/Math.sqrt(Math.max(1,(aa-sa*sa/n)*(bb-sb*sb/n)));
}
export interface Hit{x:number;y:number;size:number;score:number;index:number}
export const alternatives=(h:Hit)=>raw[h.index]!.ids;
// Input is the BGRA bitmap for one game-window thumbnail, never a desktop feed.
export async function locate(bytes:Uint8Array,w:number,h:number){
  if(w*h*4!==bytes.length || h<320 || w<400 || w*h>5000000)return [];
  const stride=w+1;
  const sums=new Int32Array(stride*(h+1)*3);
  for(let y=0;y<h;y++){
    let r=0,g=0,b=0;
    for(let x=0;x<w;x++){
      const n=(y*w+x)*4, k=(y*stride+x+1)*3, dest=k+stride*3;
      sums[dest]=sums[k]!+(r+=bytes[n+2]!);
      sums[dest+1]=sums[k+1]!+(g+=bytes[n+1]!);
      sums[dest+2]=sums[k+2]!+(b+=bytes[n]!);
    }
  }
  const patch=Buffer.alloc(300);
  const hits:Hit[]=[];
  const visited=new Uint32Array(samples.length);
  let pass=0;
  let lastYield=Date.now();
  for(const scale of [0.049,0.045,0.053,0.041,0.058,0.037,0.064,0.032,0.073]){
    const size=Math.round(h*scale),step=Math.max(2,Math.round(size/14));
    const off=Array.from({length:11},(_,i)=>Math.round(i*size/10));
    const sample=(x:number,y:number,offset=off)=>{
      const start=3*(y*stride+x);
      let min=255,max=0;
      for(let row=0;row<10;row++){
        const top=start+offset[row]!*stride*3,bot=start+offset[row+1]!*stride*3;
        const dy=offset[row+1]!-offset[row]!;
        for(let col=0;col<10;col++){
          const l=offset[col]!,r=offset[col+1]!,n=dy*(r-l);
          const pos=(row*10+col)*3;
          for(let c=0;c<3;c++)patch[pos+c]=(sums[bot+3*r+c]!-sums[bot+3*l+c]!-sums[top+3*r+c]!+sums[top+3*l+c]!)/n;
          const value=patch[pos+1]!;
          if(row>=2&&row<8){if(value<min)min=value;if(value>max)max=value;}
        }
      }
      return max-min;
    };
    for(let y=0;y+size<=h;y+=step){
      if(Date.now()-lastYield>16){await new Promise<void>(res=>setImmediate(res));lastYield=Date.now();}
      for(let x=0;x+size<=w;x+=step){
        const d=off[2]!,e=off[8]!;
        const avg=(l:number,r:number)=>{
          const a=((y+l)*stride+x)*3+1,b=((y+r)*stride+x)*3+1;
          return (sums[b+3*r]!-sums[b+3*l]!-sums[a+3*r]!+sums[a+3*l]!)/((r-l)**2);
        };
        // Skip empty or flat panels before computing the full descriptor.
        if(avg(d,e)<avg(0,size)+4 || sample(x,y)<40)continue;
        pass++;
        let best=0,index=-1;
        for(const {hash,buckets} of tables){
          const ids=buckets.get(hash(patch));
          if(!ids)continue;
          for(const id of ids){
            if(visited[id]===pass)continue;
            visited[id]=pass;
            const score=similarity(samples[id]!,patch);
            if(score>best){best=score;index=id;}
          }
        }
        if(best>=.75){
          let hit={x,y,size,score:best,index};
          for(let dy=-2;dy<=2;dy+=2)for(let dx=-2;dx<=2;dx+=2){
            if((dx===0&&dy===0)||x+dx<0||y+dy<0||x+dx+size>w||y+dy+size>h)continue;
            sample(x+dx,y+dy);
            const score=similarity(samples[index]!,patch);
            if(score>hit.score)hit={x:x+dx,y:y+dy,size,score,index};
          }
          if(hit.score>.82){
            const cx=hit.x+size/2,cy=hit.y+size/2;
            for(const factor of [.85,.91,.96,1,1.05,1.10,1.16]){
              const q=Math.round(size*factor);
              const off2=Array.from({length:11},(_,i)=>Math.round(i*q/10));
              for(let v=-1;v<=1;v++)for(let u=-1;u<=1;u++){
                const X=Math.round(cx-q/2)+u,Y=Math.round(cy-q/2)+v;
                if(X<0||Y<0||X+q>w||Y+q>h)continue;
                sample(X,Y,off2);
                const score=similarity(samples[index]!,patch);
                if(score>hit.score)hit={x:X,y:Y,size:q,score,index};
              }
            }
            hits.push(hit);
          }
        }
      }
    }
  }
  const picked:Hit[]=[];
  for(const a of hits.sort((a,b)=>b.score-a.score)){
    if(picked.some(b=>Math.hypot(a.x+a.size/2-b.x-b.size/2,a.y+a.size/2-b.y-b.size/2)<Math.max(a.size,b.size)*.63))continue;
    if(a.score>=.925)picked.push(a);
    if(picked.length===80)break;
  }
  return picked.sort((a,b)=>a.y-b.y||a.x-b.x);
}
