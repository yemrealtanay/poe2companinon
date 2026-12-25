import {coord,cells,type Board,type Frame,type readMap} from '../../shared/temple';
import {detectTiers,differences,loadHistory,metrics,parseMods,reachable,saveEntry,type Entry} from '../../shared/templeHistory';

let key='',list:Entry[]=[],active=0,view=0,pending=0,failed=false;
export function forgetActive(){active=0}
function store(){
 try{localStorage.setItem(key,JSON.stringify(list));failed=false}catch{failed=true}
}
async function readMods(img:HTMLImageElement){
 const w=Math.min(img.width,Math.round(img.height*.57)),h=Math.round(img.height*.48);
 const c=document.createElement('canvas');
 c.width=1500;c.height=Math.round(1500*h/w);
 const ctx=c.getContext('2d')!;
 ctx.drawImage(img,img.width-w,0,w,h,0,0,c.width,c.height);
 const pixels=ctx.getImageData(0,0,c.width,c.height),d=pixels.data;
 for(let i=0;i<d.length;i+=4){
  const v=d[i+2]!>105?0:255;
  d[i]=d[i+1]=d[i+2]=v;d[i+3]=255
 }
 ctx.putImageData(pixels,0,0);
 return parseMods(await window.companion.templeOcr(c.toDataURL().split(',')[1]!))
}
export function record(img:HTMLImageElement,f:Frame,map:NonNullable<ReturnType<typeof readMap>>,blocked:Set<string>,update:()=>void){
 if(map.board[76]!=='Path'||Object.keys(map.board).length<4)return;
 const time=Date.now(),group=key;
 const entry:Entry={time,board:{...map.board},blocked:[...blocked].sort(),mods:{},tiers:detectTiers(f,map)};
 active=pending=time;view=0;
 list=[entry,...list].slice(0,30);store();
 void readMods(img).catch(()=>({})).then(mods=>{
  if(group!==key||!list.includes(entry))return;
  entry.mods=mods;
  if(list[0]===entry)list=saveEntry(list,entry);
  if(pending===time)pending=0;
  store();update()
 })
}
export function correct(board:Board,blocked:Set<string>,tile?:number){
 const e=list[0];
 if(!e||e.time!==active)return;
 if(tile!==undefined)delete e.tiers[tile];
 e.board={...board};e.blocked=[...blocked].sort();store()
}
export function historyPanel(en:boolean,league:string,label:(s:string)=>string){
 const next='temple.history.1.'+league;
 if(next!==key){
  key=next;view=active=pending=0;
  try{list=loadHistory(localStorage.getItem(key));failed=false}catch{failed=true;list=[]}
 }
 const t=(tr:string,us:string)=>en?us:tr;
 const title=t('Temple geçmişi','Temple History');
 let s='<div class="th"><h3>'+title+' · '+list.length+'/30</h3>';
 if(failed)s+=t('Yerel kayıt kullanılamıyor.','Local storage unavailable.');
 const e=list[view],prev=list[view+1];
 if(!e)return s+'<div class="note">'+t('İlk tarama başlangıç kaydı olur. Lig başına son 30 farklı kayıt bu cihazda tutulur.','Your first scan sets the baseline. Keeps the last 30 distinct records per league on this device.')+'</div></div>';
 const stamp=(item:Entry)=>new Date(item.time).toLocaleString(en?'en-GB':'tr-TR');
 const room=(item:Entry,i:number)=>item.board[i]?label(item.board[i]!)+(item.tiers[i]?' T'+item.tiers[i]:''):'—';
 const count=(item:Entry)=>reachable(item).size+' / '+Object.keys(item.board).length;
 s+='<select id="thView">'+list.map((item,i)=>'<option value="'+i+'" '+(i===view?'selected':'')+'>'+stamp(item)+' · '+count(item)+'</option>').join('')+'</select>';
 s+='<p>'+t('Girişe bağlı / dolu','Reachable / occupied')+' · '+(prev?count(prev)+' → ':'')+'<b>'+count(e)+'</b></p>';
 if(prev){
  const d=differences(prev,e);
  s+='<div class="note">'+t('Karşılaştırılan kayıt','Compared with')+' · '+stamp(prev)+'</div>';
  for(const i of d.changed){
   const color=!prev.board[i]?'ok':!e.board[i]?'bad':'warn';
   s+='<div style="color:var(--'+color+')">'+coord(i)+' · '+room(prev,i)+' → '+room(e,i)+'</div>';
  }
  if(!d.changed.length)s+=t('Oda değişimi algılanmadı.','No room changes detected.');
  if(d.joined.length)s+='<p>'+t('Girişe bağlandı','Now reachable')+' · '+d.joined.map(coord).join(', ')+'</p>';
  if(d.cut.length)s+='<p>'+t('Girişten koptu','No longer reachable')+' · '+d.cut.map(coord).join(', ')+'</p>';
  if(d.opened.length||d.closed.length)s+='<details><summary>'+t('Bağlantılar','Links')+' +'+d.opened.length+' / −'+d.closed.length+'</summary>'+[...d.opened.map(x=>'+ '+x),...d.closed.map(x=>'− '+x)].join('<br>')+'</details>';
 }else s+=t('Başlangıç kaydı','Baseline');
 s+='<h3>Temple Mods</h3>';
 if(e.time===pending)s+=t('Bonuslar yerelde okunuyor…','Reading bonuses locally…');
 else if(!Object.keys(e.mods).length)s+=t('Bonuslar okunamadı.','Could not read bonuses.');
 const pct=(v?:number)=>v===undefined?'—':v+'%';
 metrics.forEach((m,i)=>{
  const a=prev?.mods[i],b=e.mods[i];
  if(a===undefined&&b===undefined)return;
  const color=a===undefined||b===undefined||a===b?'text':b>a?'ok':'bad';
  s+='<div style="display:flex;justify-content:space-between"><span>'+m[en?1:0]+'</span><b style="color:var(--'+color+')">'+(prev?pct(a)+' → ':'')+pct(b)+'</b></div>'
 });
 s+='<div class="note">'+t('— eksik veya okunamayan değer. Yalnızca görünen II ve III kademeleri karşılaştırılır.','— missing or unread value. Only visible II and III tiers are compared.')+'</div>';
 s+='<details><summary>'+t('Kayıtlı kareler','Saved tiles')+'</summary>'+cells.filter(i=>e.board[i]).map(i=>coord(i)+' · '+room(e,i)).join('<br>')+'</details>';
 return s+'<button id="thDelete">'+t('Bu kaydı sil','Delete entry')+'</button> <button id="thAll">'+t('Lig geçmişini sil','Clear league history')+'</button></div>'
}
export function wireHistory(root:HTMLElement,update:()=>void){
 const select=root.querySelector<HTMLSelectElement>('#thView');
 if(!select)return;
 select.onchange=()=>{view=Number(select.value);update()};
 for(const id of ['thDelete','thAll']){
  const btn=root.querySelector<HTMLButtonElement>('#'+id)!;
  btn.onclick=()=>{
   if(!window.confirm(btn.textContent+'?'))return;
   if(id==='thAll')list=[];else list.splice(view,1);
   view=0;store();update()
  }
 }
}
