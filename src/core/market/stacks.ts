import numbers from './numbers.json';
import type {Hit} from './recognition';

// Read just the small white labels on the icon. Uncertain values stay editable.
export function label(bytes:Uint8Array,w:number,hit:Hit){
  const {x,y,size}=hit;
  function white(i:number,j:number){
    const k=4*((y+j)*w+x+i);
    const b=bytes[k]!,g=bytes[k+1]!,r=bytes[k+2]!;
    return Math.min(b,g,r)>178 && Math.max(b,g,r)-Math.min(b,g,r)<36;
  }
  function shapes(left:number,top:number,right:number,bottom:number){
    const groups:{l:number;r:number;t:number;b:number}[]=[];
    for(let i=Math.floor(size*left);i<size*right;i++){
      const rows=[];
      for(let j=Math.floor(size*top);j<size*bottom;j++)if(white(i,j))rows.push(j);
      if(!rows.length)continue;
      const last=groups.at(-1);
      if(last&&last.r===i-1){
        last.r=i;last.t=Math.min(last.t,rows[0]!);last.b=Math.max(last.b,rows.at(-1)!);
      }else groups.push({l:i,r:i,t:rows[0]!,b:rows.at(-1)!});
    }
    return groups.filter(g=>g.b-g.t+1>=size*.12&&g.b-g.t+1<=size*.3);
  }
  const ticks=shapes(.65,.62,.99,.98).filter(g=>g.r-g.l+1<size*.1);
  const tier=ticks.length===2||ticks.length===3?ticks.length:1;
  // Compare connected labels as whole numbers, including tightly kerned pairs.
  const span=Math.abs(size-52)<=3?52:size;
  const mask=new Uint8Array(32*20),sums=new Int16Array(32*20);
  for(let j=0;j<19;j++)for(let i=0;i<30;i++){
    const k=j*32+i;
    mask[k]=Number(white(Math.floor(i*span/52),Math.floor(j*span/52)));
    sums[k+33]=mask[k]!+sums[k+32]!+sums[k+1]!-sums[k]!;
  }
  let count=1,best=0,runner=0;
  const scores=new Float32Array(51);
  for(const g of numbers){
    for(let y0=1;y0<=7 && y0+g.h<=17;y0++)for(let x0=1;x0<=9 && x0+g.w<=29;x0++){
      const start=y0*32+x0;
      const l=start-1,r=start+g.w+1;
      const area=sums[r+g.h*32]!-sums[l+g.h*32]!-sums[r]!+sums[l]!;
      if(area<g.p.length*.6||area>g.p.length*1.7)continue;
      let common=0;
      for(const pos of g.p)common+=mask[start+pos]!;
      const score=2*common/(g.p.length+area)*(g.n>=10?1.11:1);
      if(score>scores[g.n]!)scores[g.n]=score;
    }
  }
  for(let n=1;n<=50;n++){
    if(scores[n]!>best){runner=best;best=scores[n]!;count=n;}
    else runner=Math.max(runner,scores[n]!);
  }
  const clear=best>(count>=10?.86:.78) && best-runner>.022;
  return {tier,count:clear?count:1,uncertain:!clear||count!==1};
}
