import prints from './templePrints.json';
export type Frame={data:ArrayLike<number>;w:number;h:number};
export type Board=Record<number,string>;
export const rooms=Object.keys(prints);
export const cells=Array.from({length:81},(_,i)=>i);
export const coord=(i:number)=>String.fromCharCode(65+Math.floor(i/9))+(i%9+1);
export function center(i:number){return {u:i%9-Math.floor(i/9),v:i%9+Math.floor(i/9)}}
const normalized=(a:number[])=>{
 const mean=a.reduce((s,b)=>s+b,0)/a.length;
 let sq=0;
 for(let i=0;i<a.length;i++){const d=a[i]!-mean;a[i]=d;sq+=d*d}
 const len=Math.sqrt(sq)||1;
 for(let i=0;i<a.length;i++)a[i]=a[i]!/len;
 return a;
};
// Grayscale descriptors derived from the room icon catalogue at poe2db.tw/us/Atziris_Temple
const templates=Object.entries(prints).map(([name,a])=>({name,values:normalized([...a])}));
function match(f:Frame,x:number,y:number,size:number){
 let name='?',score=0;
 const a:number[]=[];
 for(let j=-6;j<=6;j++)for(let i=-6;i<=6;i++){
  const xx=x+i*size/13,yy=y+j*size/13;
  let sum=0;
  for(const dy of [-.02,.02])for(const dx of [-.02,.02]){
   const k=4*(Math.round(yy+dy*size)*f.w+Math.round(xx+dx*size));
   sum+=f.data[k]!*.3+f.data[k+1]!*.59+f.data[k+2]!*.11;
  }
  a.push(sum)
 }
 normalized(a);
 for(const t of templates){
  let s=0;
  for(let i=0;i<a.length;i++)s+=a[i]!*t.values[i]!;
  if(s>score){score=s;name=t.name}
 }
 return {score,name}
}
function gold(f:Frame,x:number,y:number){
 const k=4*(Math.round(y)*f.w+Math.round(x)),r=f.data[k]!,g=f.data[k+1]!,b=f.data[k+2]!;
 return Number(r>65&&g>r*.71&&g<r*.97&&b<g*.8);
}
function outline(f:Frame,x:number,y:number,d:number){
 let n=0;
 for(const a of [-1,1])for(const b of [-1,1])for(const t of [.12,.25,.75,.88]){
  n+=gold(f,x+a*d*.76*t,y+b*d*.65*(1-t))
 }
 return n;
}
export function readMap(f:Frame){
 const board:Board={};
 let best=0,X=0,Y=0,D=0;
 // Locate the top diamond, then fit all room outlines to the isometric grid.
 for(let d=f.h*.038;d<=f.h*.064;d+=.25){
  for(let y=Math.round(f.h*.075);y<f.h*.245;y+=2)for(let x=Math.round(f.w*.22);x<f.w*.78;x+=2){
   if(!gold(f,x,y-d*.65)||outline(f,x,y,d)<9)continue;
   let score=0;
   for(const i of cells){
    const {u,v}=center(i);
    score+=outline(f,x+d*u,y+d*.857*v,d);
   }
   if(score>best){best=score;X=x;Y=y;D=d}
  }
 }
 if(best<54)return;
 for(const i of cells){
  const {u,v}=center(i),x=X+D*u,y=Y+D*.857*v;
  const edges=outline(f,x,y,D);
  if(edges<4)continue;
  let hit={score:0,name:'?'};
  for(const size of [.69,.75,.81,.87])for(let a=-2;a<=2;a++)for(let b=-2;b<=2;b++){
   const m=match(f,x+a,y+b,D*size);
   if(m.score>hit.score)hit=m;
  }

  board[i]=edges<=11&&hit.score<.68?'Path':hit.score>.60?hit.name:'?';

 }
 return {board,X,Y,D,best}
}



// Scan a tight horizontal or vertical selection of room emblems. Suppress
// overlapping scale matches while preserving duplicate cards in separate slots.
export function readCards(f:Frame,x:number,y:number,w:number,h:number){
 const span=Math.min(w,h);
 if(span<14||Math.max(w,h)>span*24)return [];
 const hits:{name:string;x:number;y:number;score:number;size:number}[]=[];
 for(let size=span*.48;size<span*1.32;size*=1.12){
  const step=Math.max(1,size*.055);
  for(let xx=x+size*.31;xx<x+w-size*.31;xx+=step)
   for(let yy=y+size*.31;yy<y+h-size*.31;yy+=step){
    const hit=match(f,xx,yy,size);
    if(hit.score>.68)hits.push({...hit,x:xx,y:yy,size})
   }
 }
 const picked:typeof hits=[];
 for(const hit of hits.sort((a,b)=>b.score-a.score)){
  if(!picked.some(p=>Math.hypot(p.x-hit.x,p.y-hit.y)<Math.max(p.size,hit.size)*.7))picked.push(hit)
 }
 return picked.sort((a,b)=>w>h?a.x-b.x:a.y-b.y).map(p=>p.name)
}
export function neighbours(i:number){
 return [i-9,i+9,i-1,i+1].filter(j=>j>=0&&j<81&&(Math.abs(i-j)===9||Math.floor(i/9)===Math.floor(j/9)))
}
export function links(f:Frame,map:NonNullable<ReturnType<typeof readMap>>){
 const blocked=new Set<string>();
 for(const i of cells)for(const j of neighbours(i)){
  if(!map.board[i]||!map.board[j]||i>=j)continue;
  const a=center(i),b=center(j);
  let count=0;
  for(const t of [.46,.48,.5,.52,.54]){
   const x=Math.round(map.X+map.D*(a.u*(1-t)+b.u*t));
   const y=Math.round(map.Y+map.D*.857*(a.v*(1-t)+b.v*t));
   if(f.data[4*(y*f.w+x)]!>20)count++;
  }
  if(count<3)blocked.add(i+'-'+j)
 }
 return blocked;
}
// Interaction candidates only. The game preview decides direction, tier and eligibility.
const upgrades:Record<string,string[]>={
 Garrison:['Commander','Armoury','Synthflesh','ViperSpymaster'],
 Commander:['TranscendentBarracks'],TranscendentBarracks:['Armoury','ViperSpymaster','Synthflesh'],
 Armoury:['Smithy','AlchemyLab'],Smithy:['GolemWorks'],Generator:['Thaumaturge','SacrificialChamber'],
 Synthflesh:['FleshSurgeon'],AlchemyLab:['Thaumaturge'],Thaumaturge:['SacrificialChamber'],
 Corruption:['Thaumaturge','SacrificialChamber']
}
const related=(a:string,b:string)=>upgrades[a]?.includes(b)||upgrades[b]?.includes(a);
export function connected(board:Board,blocked:Set<string>){
 const seen=new Set<number>();
 if(board[76]==='Path')seen.add(76);
 for(const i of seen)for(const j of neighbours(i)){
  if(board[j]&&board[j]!=='?'&&!blocked.has(Math.min(i,j)+'-'+Math.max(i,j)))seen.add(j)
 }
 return seen
}
export function plan(board:Board,blocked:Set<string>,cards:string[]){
 const seen=connected(board,blocked);
 const options:{card:string;at:number;via:number;pair:boolean;score:number}[]=[];
 for(const card of new Set(cards))for(const at of cells){
  if(board[at]||![...rooms,'Path'].includes(card)||card==='Architect'||card==='Atziri')continue;
  const near=neighbours(at);
  if(near.some(i=>board[i]?.startsWith('Reward')||['Architect','AccessChamber','Atziri','?'].includes(board[i]!)))continue;
  const pair=near.find(i=>seen.has(i)&&card!=='Path'&&related(card,board[i]!));
  const via=pair??near.find(i=>seen.has(i)&&board[i]==='Path');
  if(via===undefined)continue;
  const score=(pair!==undefined?100:0)+(card==='Path'?0:20)+near.filter(i=>!board[i]).length;
  options.push({card,at,via,pair:pair!==undefined,score})
 }
 return options.sort((a,b)=>b.score-a.score||a.at-b.at)
}



// The console has a separate vertical strip. Find the outer gold sockets
// independently of the board, keeping identical cards in separate slots.
export function consoleCards(f:Frame,map:NonNullable<ReturnType<typeof readMap>>){
 const hits:{x:number;y:number;n:number}[]=[];
 const unit=f.h/900;
 const limit=Math.min(360*unit,map.X-map.D*9-45*unit);
 for(let x=Math.round(50*unit);x<limit;x++)for(let y=Math.round(80*unit);y<f.h-45*unit;y++){
  if(!gold(f,x+46*unit,y)&&!gold(f,x+47*unit,y))continue;
  let n=0;
  for(const a of [-1,1])for(const b of [-1,1])for(let j=1;j<10;j++){
   const xx=x+a*46*unit*j/10,yy=y+b*40*unit*(1-j/10);
   n+=gold(f,xx,yy)||gold(f,xx,yy+1)||gold(f,xx,yy-1)
  }
  if(n>=27)hits.push({x,y,n})
 }
 const cards:{y:number;name:string}[]=[];
 for(const {x,y} of hits.sort((a,b)=>b.n-a.n)){
  if(cards.some(p=>Math.abs(p.y-y)<65*unit))continue;
  const [icon]=readCards(f,x-24*unit,y-24*unit,48*unit,48*unit);
  if(icon){cards.push({y,name:icon});continue}
  let arrow=0;
  for(const sign of [-1,1])for(let j=2;j<=19;j++){
   const xx=x+(18-j)*unit,yy=y+sign*j*.86*unit;
   arrow+=gold(f,xx,yy)||gold(f,xx+1,yy)||gold(f,xx-1,yy)
  }
  if(arrow>=22)cards.push({y,name:'Path'})
 }
 return cards.sort((a,b)=>a.y-b.y).map(c=>c.name)
}
