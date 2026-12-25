import type {AppSnapshot,ItemView} from '../../shared/ipc';
import {cost,type Quotes,type Reward,type RewardScan,type Detection} from '../../shared/rewards';
import {priceEvidence} from '../../shared/evidence';

type Row=Detection & {unit?:number;league?:string;tribute?:number;number:number};
type Escape=(x:unknown)=>string;
let scan:RewardScan={hits:[]};
let rows:Row[]=[];
let serial=0;
let list:Reward[]=[];
let quotes:Quotes|undefined;
let pending=false,failed=false,ratio=false;
let revision=0;
let sequence=0;
let current='';
const fmt=(n:number)=>String(Number(n.toPrecision(4)));
const lang=(s:AppSnapshot)=>(tr:string,en:string)=>s.settings.language==='en'?en:tr;
export function receive(data:RewardScan){
  scan=data;ratio=false;
  rows=data.hits.map((h,i)=>({...h,number:i+1}));
  serial=rows.length;quotes=undefined;pending=false;failed=false;sequence++;revision++;
}
export function gearPrice(item:ItemView){
  const r=item.price.result;
  if(r?.kind==='ninja')return r.stackDivine??r.divine;
  if(r?.kind==='trade')return priceEvidence(r).guide?.typical??r.medianDivine;
}
export function addGear(item:ItemView,s:AppSnapshot){
  const id='gear-'+item.id;
  if(rows.some(r=>r.id===id))return;
  rows.push({id,options:[{id,cat:'',name:item.name}],unit:gearPrice(item),league:s.settings.league,count:1,icon:'',score:1,uncertain:false,x:0,y:0,number:++serial});
  revision++;
}
export function rewards(s:AppSnapshot){
  if(current!==s.settings.league){
    if(current)receive({hits:[]});
    current=s.settings.league;
  }
  if(!s.settings.overlay.rewardEnabled&&scan.preview)receive({hits:[]});
  return '<section id="rewards" data-v="'+revision+'" data-enabled="'+s.settings.overlay.rewardEnabled+'" data-lang="'+s.settings.language+'" data-reg="'+s.rewardRegistered+'"></section>';
}
export function wireRewards(s:AppSnapshot,esc:Escape,redraw:()=>void){
  const root=document.getElementById('rewards');
  if(!root)return;
  const t=lang(s),o=s.settings.overlay;
  const change=()=>{revision++;redraw();};
  const api=window.companion;
  const header='<h3>'+t('Ödül karşılaştır','Compare rewards')+' · '+esc(o.rewardKey)+'</h3>';
  const intro=t('Kısayolla tarama başlar. Önizleme okunamazsa Windows oyun penceresini doğrudan okumayı dener. Yalnızca Path of Exile 2 penceresi yerel olarak analiz edilir. Görüntü diske kaydedilmez, AI’a veya fiyat servisine gitmez. Fiyatlar için poe.ninja’ya lig ve kategori gönderilir.','If the thumbnail is unavailable, Windows tries to capture the game window directly. Only the Path of Exile 2 window is analysed locally. Images are never saved to disk or sent to AI or pricing services. Only league and categories are used for poe.ninja quotes.');
  const errors={file:t('32 MB altında PNG veya JPEG seç.','Choose a PNG or JPEG under 32 MB.'),game:t('PoE2 penceresi bulunamadı. Oyunun açık olduğunu kontrol et.','PoE2 window not found. Check that the game is running.'),minimized:t('PoE2 simge durumunda. Pencereyi geri yükleyip tekrar tara.','PoE2 is minimized. Restore it and scan again.'),capture:t('Oyun görüntüsü alınamadı. Oyunu öne getirip tekrar tara. Sorun sürerse Windowed Fullscreen modunu dene.','No usable game image. Bring PoE2 forward and retry. If needed, try Windowed Fullscreen.'),loading:t('Simgeler taranıyor…','Matching icons…'),consent:''};
  root.innerHTML=header+
    (!s.rewardRegistered?'<p class="error">'+t('Kısayol çakıştı. Ayarlar’dan değiştir.','Shortcut unavailable. Change it in Settings.')+'</p>':'')+
    (!o.rewardEnabled?'<p>'+intro+'</p><button class="primary" id="allow-rewards">'+t('Yerel taramayı aç','Enable local scans')+'</button>':
    '<p class="note">'+t('Ödül penceresini aç ve fareyi eşyalardan uzaklaştır. Ardından ','Open rewards and move the cursor off items. Press ')+esc(o.rewardKey)+'.</p>')+
    (o.rewardEnabled&&scan.error!=='loading'?'<button id="reward-file">'+t('Görüntü aç','Open image')+'</button>':'')+
    (scan.error?'<p>'+errors[scan.error]+'</p>':'')+
    '<div id="reward-data"></div>';
  const open=root.querySelector<HTMLButtonElement>('#reward-file');
  if(open)open.onclick=async()=>{open.disabled=true;try{await api.rewardFile()}finally{open.disabled=false}};
  const allow=root.querySelector<HTMLButtonElement>('#allow-rewards');
  if(allow)allow.onclick=async()=>{allow.disabled=true;await api.updateSettings({overlay:{rewardEnabled:true}});change();};
  if(scan.error==='loading')return;
  if(!list.length){
    void api.rewardList().then(l=>{list=l;if(root.isConnected)change();});return;
  }
  if(!quotes&&!pending&&!failed&&(rows.length||scan.preview)){
    const token=++sequence;
    pending=true;
    const cats=[...new Set(rows.flatMap(r=>r.options.map(x=>x.cat).filter(Boolean)))];
    void api.rewardPrices(cats).then(q=>{
      if(token!==sequence)return;
      if(q.league===s.settings.league)quotes=q;else failed=true;
    }).catch(()=>{if(token===sequence)failed=true;}).finally(()=>{if(token===sequence){pending=false;change();}});
  }
  const target=root.querySelector<HTMLElement>('#reward-data')!;
  const chaos=quotes?.prices.chaos;
  const value=(r:Row)=>cost(r.league?r.league===s.settings.league?r.unit:undefined:quotes?.prices[r.id],r.count,chaos);
  const rank=(r:Row)=>{
    const div=value(r)?.divine;
    return div===undefined?-1:ratio?r.tribute?div/r.tribute:-1:div;
  };
  const sorted=rows.slice().sort((a,b)=>rank(b)-rank(a)||a.number-b.number);
  const ex=quotes?.prices.exalted;
  const total=t('Toplam','Total'),qty=t('Adet','Qty');
  target.innerHTML=`<div class="note">${esc(s.settings.league)} · ${t("Önbellek kullanılabilir","May use cached data")} · poe.ninja ${esc(quotes?.at??'')} ${pending?t('Fiyatlar alınıyor…','Loading prices…'):''}</div>
    ${failed||quotes?.failed.length?'<div class="error">'+t('Bazı fiyatlar alınamadı.','Some prices unavailable.')+' '+esc(quotes?.failed.join(', '))+'</div>':''}
    ${ex&&chaos?'<p class="exchange">1 ex ≈ '+fmt(ex/chaos)+' chaos · 1 div ≈ '+fmt(1/chaos)+' chaos</p>':''}
    ${scan.preview?`<div class="reward-map"><img draggable="false" src="${scan.preview}" alt="PoE2">${rows.filter(r=>r.icon).map(r=>'<span style="left:'+r.x*100+'%;top:'+r.y*100+'%">'+r.number+'</span>').join('')}</div>
    <p class="note">${t('Sadece ödül alanını seçmek için resimde dikdörtgen çiz. Yeni tarama için tekrar kısayola bas.','Drag a rectangle to keep only rewards in that area. Press the hotkey again to rescan.')}</p>`:''}
    <div class="row"><button id="reward-mode">${ratio?'✓ Chaos / 1000 Tribute':'✓ '+total} ⇄</button>
    <button id="reward-refresh">${t('Yenile','Refresh')}</button><button id="reward-clear">${t('Temizle','Clear')}</button></div>
    <p class="note">${t('Yaklaşık değer. ? işaretli adet ve kademeleri kontrol et. Okunamayan adet 1 sayılır. Rare modları için Ctrl+C → ','Estimates only. Check marked counts and tiers. Unreadable stacks default to 1. For rare gear use Ctrl+C → ')}${esc(o.itemHotkey)} → ${t('Ödüllere ekle','Add to rewards')}.</p>
    ${sorted.length?'':'<p>'+t('Eşleşme yok. İsimle ödül ekleyebilirsin.','No matches. Add rewards by name.')+'</p>'}
    ${sorted.map((r,k)=>{
      const v=value(r);
      return `<article class="reward-card ${k===0&&rank(r)>0?'winner':''}" data-row="${r.number}">
        <div class="reward-head">${r.icon?'<img src="'+r.icon+'" alt="">':''}<b>#${r.number}</b>
        ${r.options.length===1?'<strong>'+esc(r.options[0]?.name)+'</strong>':'<select aria-label="Tier">'+r.options.map(x=>'<option value="'+esc(x.id)+'" '+(r.id===x.id?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select>'}
        <button aria-label="Remove">×</button></div>
        <div class="reward-value">${v?'≈ '+(v.chaos!==undefined?fmt(v.chaos)+' chaos · ':'')+fmt(v.divine)+' div':'—'}</div>
        <div class="reward-fields"><label>${qty} ${r.uncertain?'?':''}<input name="count" type="number" min="1" max="99999" value="${r.count}"></label>
        <label>Tribute<input name="tribute" type="number" min="1" placeholder="—" value="${r.tribute??''}"></label>
        ${v?.chaos&&r.tribute?'<span>'+fmt(1000*v.chaos/r.tribute)+' chaos / 1k</span>':''}</div>
      </article>`;
    }).join('')}
    <div class="row"><input type="text" list="reward-catalog" id="reward-search" placeholder="${t('Örn. Exalted Orb','e.g. Exalted Orb')}"><datalist id="reward-catalog">${list.map(x=>'<option value="'+esc(x.name)+'"></option>').join('')}</datalist><button id="reward-add">+ ${t('Ekle','Add')}</button></div>
    <p class="note">${intro}</p>`;
  const reset=()=>{quotes=undefined;failed=false;pending=false;sequence++;change();};
  target.querySelector<HTMLButtonElement>('#reward-mode')!.onclick=()=>{ratio=!ratio;change();};
  target.querySelector<HTMLButtonElement>('#reward-clear')!.onclick=()=>{receive({hits:[]});redraw();};
  target.querySelector<HTMLButtonElement>('#reward-refresh')!.onclick=reset;
  const search=target.querySelector<HTMLInputElement>('#reward-search')!;
  target.querySelector<HTMLButtonElement>('#reward-add')!.onclick=()=>{
    const input=search.value.trim().toLowerCase();
    const entry=list.find(x=>x.id===input||x.name.toLowerCase()===input);
    if(!entry){search.setCustomValidity(t('Listeden seç','Select from the list'));search.reportValidity();return;}
    rows.push({id:entry.id,options:[entry],number:++serial,icon:'',count:1,score:1,x:0,y:0,uncertain:false});
    reset();
  };
  search.oninput=()=>search.setCustomValidity('');
  target.querySelectorAll<HTMLElement>('[data-row]').forEach(card=>{
    const r=rows.find(x=>x.number===Number(card.dataset.row))!;
    card.querySelector('button')!.onclick=()=>{rows=rows.filter(x=>x!==r);change();};
    const select=card.querySelector('select');
    if(select)select.onchange=()=>{r.id=select.value;change();};
    card.querySelectorAll('input').forEach(input=>input.onchange=()=>{
      const v=Number(input.value);
      if(input.name==='count'){
        if(Number.isInteger(v)&&v>=1&&v<=99999){r.count=v;r.uncertain=false;}
      }else r.tribute=Number.isSafeInteger(v)&&v>0?v:undefined;
      change();
    });
  });
  const map=target.querySelector<HTMLElement>('.reward-map');
  if(map)map.onpointerdown=e=>{
    const rect=map.getBoundingClientRect();
    const x=(e.clientX-rect.left)/rect.width,y=(e.clientY-rect.top)/rect.height;
    map.setPointerCapture(e.pointerId);
    const box=document.createElement('i');map.append(box);
    map.onpointermove=m=>{
      const a=(m.clientX-rect.left)/rect.width,b=(m.clientY-rect.top)/rect.height;
      box.style.cssText='left:'+Math.min(a,x)*100+'%;top:'+Math.min(b,y)*100+'%;width:'+Math.abs(a-x)*100+'%;height:'+Math.abs(b-y)*100+'%';
    };
    map.onpointerup=m=>{
      box.remove();map.onpointermove=null;
      const a=(m.clientX-rect.left)/rect.width,b=(m.clientY-rect.top)/rect.height;
      if(Math.abs(a-x)<.02||Math.abs(b-y)<.02)return;
      rows=rows.filter(r=>!r.icon||(r.x-x)*(r.x-a)<=0&&(r.y-y)*(r.y-b)<=0);
      change();
    };
  };
}
