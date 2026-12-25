import {historyPanel,wireHistory,record,correct,forgetActive} from './templeHistory';
import {consoleCards,cells,center,connected,coord,links,neighbours,plan,readCards,readMap,rooms,type Frame} from '../../shared/temple';

let map:ReturnType<typeof readMap>, frame:Frame, source:HTMLCanvasElement|undefined;
let blocked=new Set<string>(), cards:string[]=[], selected=76, reviewed=false, busy=false, revision=0;
let status='' as ''|'game'|'capture'|'minimized'|'error'|'missing'|'none'|'found';
let focus=-1;
const aliases:Record<string,string>={Synthflesh:'Prosthetic Research / Synthflesh Lab',Commander:"Commander’s Chamber",SacrificialChamber:'Altar of Sacrifice',Vault:'Sealed Vault'};
const label=(name:string)=>aliases[name]??name.replace(/([a-z])([A-Z])/g,'$1 $2');
const options=(value:string)=>['Path',...rooms].map(n=>'<option value="'+n+'" '+(n===value?'selected':'')+'>'+label(n)+'</option>').join('');
const edge=(i:number,j:number)=>Math.min(i,j)+'-'+Math.max(i,j);
export function temple(en:boolean,league:string){
 const history=historyPanel(en,league,label);
 const t=(tr:string,eng:string)=>en?eng:tr;
 const msg={game:t('PoE2 penceresi bulunamadı. Oyunun açık olduğunu kontrol et.','PoE2 window not found. Check that the game is running.'),minimized:t('PoE2 simge durumunda. Pencereyi geri yükleyip tekrar tara.','PoE2 is minimized. Restore it and scan again.'),capture:t('Oyun görüntüsü alınamadı. Oyunu öne getirip tekrar tara. Sorun sürerse Windowed Fullscreen modunu dene.','No usable game image. Bring PoE2 forward and retry. If needed, try Windowed Fullscreen.'),error:t('Oyun penceresi veya görüntü okunamadı.','Game window or image unavailable.'),missing:t('Harita bulunamadı. Temple Console açıkken tekrar tara veya tam ekran görüntüsünü aç.','Map not found. Scan with Temple Console open or load a full screenshot.'),none:t('Simge tanınmadı. Daha dar seç veya elle ekle.','No match. Select more tightly or add manually.'),found:t('Okunan kartları kontrol et.','Review the detected cards.'),'':''};
 let html='<section id="tp" data-rev="'+revision+'"><h3>Temple Planner</h3><div class="note">'+t('Tek kare, yerel analiz. Son 30 kayıt lig bazında saklanır. Görüntü kaydedilmez.','Local analysis. Keeps 30 records per league, without images.')+'</div><button id="tpScan" '+(busy?'disabled':'')+'>'+ (busy?'…':t('PoE2 penceresini tara','Scan PoE2 window'))+'</button> <button id="tpFile">'+t('Görüntü aç','Open image')+'</button><input hidden type="file" accept="image/png,image/jpeg,image/webp" id="tpInput">';
 if(source)html+=' <button id="tpClear">'+t('Temizle','Clear')+' </button> <button id="tpHistory">'+t('Geçmiş','History')+'</button>';
 if(!map||!source)return html+'<p>'+msg[status]+'</p>'+history+'</section>';
 const board=map.board,seen=connected(board,blocked);
 const choices=reviewed?plan(board,blocked,cards):[];
 const top=choices.slice(0,3);
 html+='<h3>1 · '+t('Haritayı kontrol et','Check layout')+' · '+seen.size+' / '+Object.keys(board).length+'</h3><div class="note">'+t('Yeşil halkalar girişe bağlı. Düzeltmek için kareye dokun.','Green rings connect to the entrance. Tap a tile to edit.')+'</div><canvas id="tpMap" width="900" height="800"></canvas>';
 html+='<b>'+coord(selected)+'</b> <select id="tpEdit"><option value="">'+t('Boş','Empty')+'</option><option '+(board[selected]==='?'?'selected':'')+'>?</option>'+options(board[selected]??'')+'</select>';
 if(board[selected])for(const j of neighbours(selected).filter(i=>board[i]))html+=' <button data-link="'+j+'">'+(blocked.has(edge(j,selected))?'× ':'✓ ')+coord(j)+'</button>';
 html+='<h3>2 · '+t('Kartları oku · deneysel','Read cards · experimental')+'</h3><div class="note">'+t('Otomatik okunan listeyi kontrol et. Eksik kartın simgesini çerçevele veya elle ekle.','Check the detected list. Drag around missing icons or add cards manually.')+'</div><div class="tpShot"><canvas id="tpCards"></canvas></div><div>'+msg[status]+'</div>';
 html+='<select id="tpPick">'+options('Garrison')+'</select> <button id="tpAdd">+ '+t('Kart','Card')+'</button><div>'+cards.map((c,i)=>'<button data-drop="'+i+'">'+label(c)+' ×</button>').join(' ')+'</div>';
 html+='<h3>3 · '+t('Sonraki hamle','Next move')+'</h3>';
 if(!seen.size)html+=t('Girişteki I5 yolunu kontrol et.','Check the I5 entrance path.');
 else if(!cards.length)html+=t('Öneri için kart ekle.','Add cards for suggestions.');
 else if(!reviewed)html+='<button id="tpReview">'+t('Harita ve kartları doğruladım','Confirm layout and cards')+'</button>';
 else {
  html+=top.map((o,i)=>'<button class="tpChoice" data-focus="'+o.at+'">'+(i+1)+'. '+label(o.card)+' → '+coord(o.at)+' · '+(o.pair?t('Olası etkileşim','Potential synergy'):t('Yola komşu','Beside path'))+' · '+label(board[o.via]!)+' '+coord(o.via)+'</button>').join('')||t('Güvenilir aday bulunamadı.','No supported candidate.');
  html+='<div class="note">'+t('Bunlar tek hamle için alternatifler. Tier, özel koşullar ve yol yönünü oyun önizlemesinde kontrol et. Her hamleden sonra tekrar tara.','Alternatives for one move. Check tiers, conditions and path directions in the game preview. Rescan after each move.')+'</div>'
 }
 return html+history+'</section>'
}
export function wireTemple(render:()=>void){
 const root=document.querySelector<HTMLElement>('#tp')!;
 const btn=(id:string)=>root.querySelector<HTMLButtonElement>('#tp'+id)!;
 const update=()=>{revision++;render()};
 wireHistory(root,update);
 const reset=()=>{forgetActive();source=undefined;frame={data:[],w:0,h:0};map=undefined;cards=[];blocked.clear();selected=76;status='';reviewed=false;focus=-1};
 async function scan(file?:File){
  if(busy)return;
  reset();busy=true;update();
  let url='';
  try{
   const img=new Image();
   const result=file?(url=URL.createObjectURL(file)):await window.companion.templeFrame();
   if(result==='game'||result==='minimized'||result==='capture'){status=result;return}
   img.src=result;
   if(!img.src||!img.getAttribute('src'))throw Error();
   await img.decode();
   const canvas=document.createElement('canvas');
   canvas.height=900;canvas.width=Math.round(900*img.width/img.height);
   if(canvas.width>4000||canvas.width<600)throw Error();
   const ctx=canvas.getContext('2d')!;
   ctx.drawImage(img,0,0,canvas.width,900);
   frame={data:ctx.getImageData(0,0,canvas.width,900).data,w:canvas.width,h:900};
   map=readMap(frame);
   if(map){source=canvas;blocked=links(frame,map);cards=consoleCards(frame,map);record(img,frame,map,blocked,update);if(cards.length)status="found"}else {reset();status='missing'}
  }catch{status='error'}finally{if(url)URL.revokeObjectURL(url);busy=false;update()}
 }
 btn('Scan').onclick=()=>void scan();
 const input=root.querySelector<HTMLInputElement>('#tpInput')!;
 btn('File').onclick=()=>input.click();
 input.onchange=()=>{if(input.files?.[0])void scan(input.files[0])};
 if(!map||!source)return;
 btn('History').onclick=()=>root.querySelector('.th')?.scrollIntoView({block:'start'});
 btn('Clear').onclick=()=>{reset();update()};
 const {X,Y,D,board}=map;
 const canvas=root.querySelector<HTMLCanvasElement>('#tpMap')!,ctx=canvas.getContext('2d')!;
 ctx.drawImage(source,X-D*9,Y-D*1.14,D*18,D*16,0,0,900,800);
 const seen=connected(board,blocked),top=reviewed?plan(board,blocked,cards).slice(0,3):[];
 const point=(i:number)=>({x:450+50*center(i).u,y:57+42.85*center(i).v});
 for(const i of cells){
  const {x,y}=point(i);
  if(board[i]||selected===i){
   ctx.beginPath();ctx.arc(x,y,30,0,Math.PI*2);
   ctx.strokeStyle=i===selected?'#ffe59e':seen.has(i)?'#82d9ab':'#978e86';ctx.lineWidth=i===selected?5:2;ctx.stroke();
  }
  const ids=top.flatMap((o,j)=>o.at===i?[j+1]:[]);
  if(ids.length){
   ctx.fillStyle=focus===i?'#fff':'#ffd184';ctx.beginPath();ctx.arc(x,y,31,0,Math.PI*2);ctx.fill();
   ctx.fillStyle='#20180b';ctx.font='bold 23px Segoe UI';ctx.textAlign='center';ctx.fillText(ids.join('/'),x,y+8);
  }
 }
 const change=()=>{reviewed=false;focus=-1;status='';update()};
 canvas.onclick=e=>{
  const r=canvas.getBoundingClientRect();
  const u=((e.clientX-r.left)*900/r.width-450)/50,v=((e.clientY-r.top)*800/r.height-57)/42.85;
  const a=Math.round((v-u)/2),b=Math.round((v+u)/2);
  if(a>=0&&a<9&&b>=0&&b<9){selected=9*a+b;update()}
 };
 const select=(id:string)=>root.querySelector<HTMLSelectElement>('#tp'+id)!;
 select('Edit').onchange=()=>{
  const val=select('Edit').value;
  if(val)board[selected]=val;else delete board[selected];
  for(const j of neighbours(selected))blocked.delete(edge(j,selected));
  correct(board,blocked,selected);change()
 };
 root.querySelectorAll<HTMLButtonElement>('[data-link]').forEach(b=>b.onclick=()=>{
  const k=edge(selected,Number(b.dataset.link));if(blocked.has(k))blocked.delete(k);else blocked.add(k);correct(board,blocked);change()
 });
 btn('Add').onclick=()=>{cards.push(select('Pick').value);change()};
 root.querySelectorAll<HTMLButtonElement>('[data-drop]').forEach(b=>b.onclick=()=>{cards.splice(Number(b.dataset.drop),1);change()});
 if(btn('Review'))btn('Review').onclick=()=>{reviewed=true;update();btn('Map').scrollIntoView?.({block:'nearest'})};
 root.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach(b=>b.onclick=()=>{focus=Number(b.dataset.focus);update();btn('Map').scrollIntoView?.({block:'nearest'})});
 const card=root.querySelector<HTMLCanvasElement>('#tpCards')!,c=card.getContext('2d')!;
 card.width=source.width;card.height=source.height;c.drawImage(source,0,0);
 const xy=(e:PointerEvent)=>{const r=card.getBoundingClientRect();return [Math.max(0,Math.min(card.width,(e.clientX-r.left)*card.width/r.width)),Math.max(0,Math.min(card.height,(e.clientY-r.top)*card.height/r.height))] as const};
 let x=0,y=0;
 card.onpointerdown=e=>{[x,y]=xy(e);card.setPointerCapture(e.pointerId)};
 card.onpointermove=e=>{if(card.hasPointerCapture(e.pointerId)){const [a,b]=xy(e);c.drawImage(source!,0,0);c.strokeStyle='#ffd184';c.lineWidth=3;c.strokeRect(x,y,a-x,b-y)}};
 card.onpointerup=e=>{
  if(!card.hasPointerCapture(e.pointerId))return;
  const [a,b]=xy(e);
  const found=readCards(frame,Math.min(x,a),Math.min(y,b),Math.abs(x-a),Math.abs(y-b));
  cards.push(...found);status=found.length?'found':'none';reviewed=false;focus=-1;update()
 }
}
