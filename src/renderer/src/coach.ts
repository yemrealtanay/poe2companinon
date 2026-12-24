import {deathKey,observed,decision,route,weaknesses} from '../../shared/coach';
import {money,resists,type Sheet} from '../../shared/defence';
import type {AppSnapshot,ItemView} from '../../shared/ipc';
import {read,storageKey} from './defence';

type Esc=(x:unknown)=>string;
const lang=(s:AppSnapshot)=>(tr:string,en:string)=>s.settings.language==='en'?en:tr;
const num=(n:number)=>Number(n.toPrecision(4));
const drafts=new Map<string,Record<string,string>>();
const key=(s:AppSnapshot)=>JSON.stringify([s.profile?.character,s.settings.league,s.item?.id]);
const draft=(s:AppSnapshot)=>drafts.get(key(s))??{};
function sheetFor(s:AppSnapshot){
  const sheet:Sheet={current:{},cap:{fire:75,cold:75,lightning:75,chaos:75},priority:'life'};
  if(!s.profile||!s.defence)return sheet;
  const raw=read(s);
  if(raw.fingerprint!==s.defence.fingerprint)return sheet;
  for(const k of resists){
    if(raw[k] && Number.isFinite(Number(raw[k])))sheet.current[k]=Number(raw[k]);
    if(Number(raw[k+'Cap'])>=1 && Number(raw[k+'Cap'])<=90)sheet.cap[k]=Number(raw[k+'Cap']);
  }
  return sheet;
}
type Moment={at:string;zone:string;current:Sheet['current'];risks:ReturnType<typeof weaknesses>};
function history(s:AppSnapshot):Moment[]{
  if(!s.profile)return [];
  try{const a=JSON.parse(localStorage.getItem(storageKey(s)+':deaths')??'[]');return Array.isArray(a)?a:[];}catch{return [];}
}
export function recordDeath(s:AppSnapshot){
  const death=s.state.lastDeath;
  const id=deathKey(s);
  if(!id||!death)return;
  const rows=history(s);
  if(rows.some(h=>h.at===death.at))return;
  const sheet=sheetFor(s);
  rows.unshift({at:death.at,zone:death.zone,current:sheet.current,risks:weaknesses(sheet)});
  try{localStorage.setItem(id,JSON.stringify(rows.slice(0,20)));}catch{ /* optional history */ }
}
export function dashboard(s:AppSnapshot,esc:Esc){
  const t=lang(s),p=s.profile;
  if(!p)return '<section><h3>Companion</h3><button data-jump="equipment">'+t('Karakter veya plan aktar','Import character or plan')+'</button></section>';
  const deaths=history(s),last=deaths[0],sheet=sheetFor(s);
  const gaps=weaknesses(sheet);
  const open=p.advice?.filter(a=>a.status==='open')??[];
  const done=p.advice?.filter(a=>a.status!=='open').slice(-2)??[];
  const imported=p.imported;
  const missed=imported?.skills.length?s.build?.skills.filter(x=>!imported.skills.some(n=>n.toLowerCase()===x.name.toLowerCase())):[];
  const risk=(g:ReturnType<typeof weaknesses>[number])=>esc(g.k)+' · '+g.missing+t(' puan açık',' points short')+' · +'+g.extra+'% '+t('hasar','damage');
  return `<section class="advisor"><h3>Companion · ${esc(p.character)}</h3>
  <b>${esc(p.goals?.[0]||t('Hedefini Ekipman’dan belirle','Set your goal in Equipment'))}</b> · ${esc(p.budget??'—')}
  ${imported?`<p>${esc([imported.league,...imported.skills].join(' · '))}</p>`:''}
  ${missed?.length?'<p>'+t('Aktarımda görünmeyen hedef skiller','Target skills absent from import')+' · '+esc(missed.map(x=>x.name).join(', '))+'</p>':''}
  ${open.length?'<p>'+t('Sıradaki','Next')+' · '+esc(open.at(-1)?.text)+'</p>':''}
  ${done.map(a=>'<div class="note">'+esc(a.status)+' · '+esc(a.text)+' '+esc(a.outcome??'')+'</div>').join('')}
  <button data-jump="equipment">${t('Hedefler ve geçmiş','Goals and history')}</button></section>
  <section class="advisor"><h3>Death Detective · ${deaths.length}</h3>
  ${last?`<b>${esc(last.zone)} · ${esc(last.at)}</b><p>${t('Bu bölgede','In this area')} ×${deaths.filter(d=>d.zone===last.zone).length}</p>
  ${last.risks.map(g=>'<div>'+risk(g)+(sheet.current[g.k]!==undefined?' · '+esc(last.current[g.k])+' → '+esc(sheet.current[g.k])+'%':'')+'</div>').join('')}
  <details><summary>${t('Son ölümler','Recent deaths')}</summary>${deaths.map(d=>'<p>'+esc(d.at)+' · '+esc(d.zone)+' · '+esc(d.risks.map(g=>g.k+' −'+g.missing).join(', '))+'</p>').join('')}</details>`:t('Yeni bir ölüm bekleniyor.','Waiting for a live death event.')}
  <h4>${t('Şu anki direnç açıkları','Current resistance gaps')}</h4>
  ${gaps.map(g=>'<div>'+risk(g)+'</div>').join('')||t('Bilinen değerlerde açık yok.','No gaps in known values.')}
  <p class="note">${Object.keys(sheet.current).length}/4 · ${t('Savunma ekranına girdiğin değerler kullanılır. Ek hasar aynı türde, delmesiz vuruşun direnç sınırına göre farkıdır. Ölüm sebebi bilinmiyor.','Uses your Defence entries. Extra damage compares a hit of that type against capped resistance without penetration. Cause of death is unknown.')}</p>
  <button data-jump="defence">${t('Dirençleri gir ve yükseltme ara','Enter resistances and find upgrades')}</button></section>`;
}

export function intake(s:AppSnapshot){
  const t=lang(s);
  return `<section class="advisor"><h3>${t('Dosyadan aktar','Import from file')}</h3>
  <p class="note">${t('PoB gerekmez. Oyunun .build dosyası bu oturumun hedef planını değiştirir. PoE2 karakter JSON’u veya Companion profil JSON’u yalnızca tanınan ekipman yuvalarını ve karakter bilgilerini günceller. Hedefler ve notlar korunur.','No PoB required. A game .build file changes the session target. PoE2 character JSON or Companion profile JSON updates recognized slots and character data only. Goals and notes stay intact.')}</p>
  ${s.profile?'<button id="export-gear">'+t('Karakter ve ekipmanı dışa aktar','Export character and equipment')+'</button>':''}
  <input type="file" id="import-plan" accept=".build,.json"><p id="preview-plan"></p>
  <button id="commit-plan" hidden>${t('Önizlemeyi uygula','Apply preview')}</button></section>`;
}
export function loot(i:ItemView,s:AppSnapshot,esc:Esc){
  const t=lang(s),d=decision(i),c=i.craft,a=c.affixes;
  const actions:Record<string,string>={
    identify:t('Önce tanımla','Identify first'),worn:t('Zaten takılı','Already equipped'),
    compare:t('Takmayı değerlendir','Consider equipping'),keep:t('Build için sakla','Keep for your build'),
    sell:t('İlanları karşılaştır','Compare listings'),craft:t('Craft adayı','Craft candidate'),
    check:t('Geri dönüşümden önce modları kontrol et','Review mods before salvaging'),
    hold:t('Kararı beklet','Hold for evidence')};
  const market=d.market?num(d.market.quick)+'–'+num(d.market.patient)+' div':t('Güvenilir fiyat aralığı yok','No reliable price range');
  const first=d.upgrade?.better?.[0];
  return `<section class="advisor"><h3>Loot · ${actions[d.action]}</h3>
    <b>${esc(d.upgrade?.slotLabel??i.fit.slotLabel??i.itemClass??'—')}</b> · ${esc(i.fit.summary)}
    ${first?'<p class="up">'+esc(first.text)+' · '+esc(first.delta??first.item)+'</p>':''}
    <p>${t('İlan aralığı','Asking range')} · ${market}</p>
    <div>${t('Koru','Protect')} · ${esc([...(c.locked??[]),...(c.wanted?.have??[])].join(' · ')||'—')}</div>
    <div>${t('Eksik','Missing')} · ${esc(i.fit.missing?.slice(0,3).join(' · ')||'—')}</div>
    <div class="note">${i.craftBlocked||i.corrupted?t('Değiştirmeyi durdur.','Stop modifying.'):d.open?
      'Prefix +'+a.openPrefix+' · Suffix +'+a.openSuffix:c.stage==='rare'?a.known?t('Dolu. Mod kaybı riskini hazır fiyatla kıyasla.','Full. Compare mod loss risk with buying.'):t('Affix kontrolü için Ctrl+Alt+C','Check affixes with Ctrl+Alt+C'):esc(c.headline)}</div>
    ${s.profile?'<button id="save-decision">'+t('Kararı takip et','Track decision')+'</button>':''}
  </section>`;
}

export function lab(i:ItemView,s:AppSnapshot,esc:Esc){
  const t=lang(s),pool=i.pool;
  if(i.craftBlocked||!['rare','magic','normal'].includes(i.craft.stage))return '';
  const groups=pool?.groups??[];
  const a=i.craft.affixes;
  const guide=i.craft.stage!=='rare'?t('Nadirlik değişince eşyayı tekrar kopyala.','Copy again after changing rarity.'):
    !a.known?t('Dur. Ctrl+Alt+C ile açık affix sayısını doğrula.','Stop. Use Ctrl+Alt+C to verify open affixes.'):
    a.total===a.max?t('Dur. Yer açmak mevcut modları riske atar. Önce hazır alternatifi fiyatla.','Stop. Making room risks existing mods. Price a replacement first.'):
    t('Açık yer var. Her değişiklikte tekrar kopyala. Aynı deneme için yeni taban gerekebilir.','Room to add a mod. Copy again after each change. Repeating the attempt may need a fresh base.');
  const row=(n:string,label:string,hint='')=>'<label>'+label+'<input name="'+n+'" inputmode="decimal" placeholder="'+esc(hint)+'"></label>';
  return `<section class="advisor" id="craft-lab" data-item="${i.id}" data-rates="${esc(s.market.updatedAt)}" data-owner="${esc(s.profile?.character)}"><h3>Craft Lab · iLvl ${esc(i.itemLevel??'—')}</h3>
    <p>${guide}</p>
    ${pool?`<div class="note">${groups.length} ${t('aday grup · en yüksek uygun tier gösteriliyor. Kaynak PoB2. Omen ve Essence gibi özel kurallar hariç.','candidate groups · highest eligible tier shown. PoB2 data. Excludes special rules like Omens and Essences.')}</div>
    ${pool.unresolved?'<p class="error">'+t('Bazı gruplar doğrulanamadı. Çakışmaları kontrol et.','Some groups unresolved. Check conflicts.')+'</p>':''}
    ${pool.blocked.length?'<p>'+t('Mevcut gruplar','Occupied groups')+' · '+esc(pool.blocked.join(', '))+'</p>':''}
    <select name="goal"><option value="">${t('Hedef mod seç','Pick a target mod')}</option>${groups.map(g=>'<option value="'+esc(g.group)+'">'+esc(g.side+' · '+g.text+' · Lv '+g.level)+'</option>').join('')}</select>`:t('Taban veya iLvl doğrulanamadı.','Base or iLvl unavailable.')}
    <p id="route-info"></p>
    <button id="load-rates">${t('Exalt ve Omen fiyatlarını yenile','Refresh Exalt and Omen prices')}</button>
    <p class="note">${t('İki alternatif için başlangıç durumuna dönüş dahil deneme maliyetini ve varsayımsal başarı oranını gir. Mod ağırlıkları bilinmiyor.','Compare two routes. Include reset costs in each independent attempt. Supply assumed odds. Roll weights are unknown.')}</p>
    <div class="lab-grid">${row('budget',t('Bütçe','Budget')+' · div')}${row('buy',t('Hazır al','Buy')+' · div')}
    ${['A','B'].map(k=>row(k,t('Maliyet ','Cost ')+k+' · div')+row(k+'p',t('Başarı ','Success ')+k+' %')).join('')}</div>
    <details><summary>${t('A oranını kendi denemelerimden hesapla','Estimate A from my trials')}</summary>
    <div class="lab-grid">${row('hits',t('Başarılı','Hits'))}${row('total',t('Toplam','Trials'))}</div>
    <p class="note">${t('Aynı başlangıç ve hedef gerekir. Örnek küçükse aralık geniştir.','Use the same starting state and goal. Small samples give wide intervals.')}</p></details>
    <output></output></section>`;
}
function calc(d:Record<string,string>,k:string){
  const n=(x:string)=>Number((d[x]??'').replace(',','.'));
  const empirical=k==='A' && (d.hits||d.total);
  const chance=empirical?(d.hits?observed(n('hits'),n('total'))?.rate:undefined):n(k+'p');
  if(!chance)return;
  return route(n('budget'),n(k),chance,d.buy?n('buy'):undefined);
}
export function aiContext(s:AppSnapshot){
  const i=s.item;
  if(!i)return;
  const d=draft(s);
  const extra=document.querySelector<HTMLInputElement>('#include-history')?.checked;
  const result=JSON.stringify({blocked:i.craftBlocked,affixes:i.craft.affixes,locked:i.craft.locked,targets:i.craft.wanted,
    candidate:i.pool?.groups.find(g=>g.group===d.goal),unknownGroups:i.pool?.unresolved,
    routeNote:document.getElementById('route-info')?.textContent,
    sampleA:d.hits&&d.total?observed(Number(d.hits),Number(d.total)):undefined,
    assumedScenariosDiv:{A:calc(d,'A'),B:calc(d,'B')},
    ...(extra?{goals:s.profile?.goals.slice(0,3),budget:s.profile?.budget,lastDecisions:s.profile?.advice.slice(-3).map(a=>[a.status,a.text.slice(0,250),a.outcome?.slice(0,100)]),
      skills:s.build?.skills.slice(0,10).map(x=>x.name),currentSkills:s.profile?.imported?.skills.slice(0,10),defence:sheetFor(s),gaps:weaknesses(sheetFor(s))}:{})});
  return result.length<=6000?result:undefined;
}
export function wireCoach(s:AppSnapshot,jump:(tab:'equipment'|'defence'|'status')=>void){
  const t=lang(s),api=window.companion;
  document.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach(b=>b.onclick=()=>jump(b.dataset.jump==='equipment'?'equipment':'defence'));
  const file=document.querySelector<HTMLInputElement>('#import-plan');
  const submit=document.querySelector<HTMLButtonElement>('#commit-plan');
  const preview=document.getElementById('preview-plan');
  const download=document.getElementById('export-gear');
  if(download && preview)download.onclick=async()=>{
    const status=await api.exportGear();
    if(status!=='cancel')preview.textContent=status==='ok'?t('Dosya kaydedildi.','Saved.'):t('Kaydedilemedi.','Save failed.');
  };
  if(file&&submit&&preview){
    const error=t('Dosya okunamadı. Geçerli bir .build veya karakter JSON’u seç (en çok 2 MB).','Choose a valid .build or character JSON (2 MB maximum).');
    file.onchange=async()=>{
      submit.hidden=true;
      preview.textContent='';
      const f=file.files?.[0];
      if(!f)return;
      try{
        if(f.size>2000000)throw Error();
        const text=await f.text();
        const result=await api.importFile(text,false);
        if(file.files?.[0]!==f)return;
        if(!result.ok)throw Error();
        preview.textContent=result.summary;
        submit.hidden=false;
        submit.onclick=async()=>{
          submit.disabled=true;
          const status=await api.importFile(text,true);
          preview.textContent=status.ok?t('Aktarıldı','Imported'):error;
          submit.hidden=true;
          submit.disabled=false;
          if(status.ok)jump('status');
        };
      }catch{preview.textContent=error;}
    };
  }
  const i=s.item;
  if(!i)return;
  const save=document.querySelector<HTMLButtonElement>('#save-decision');
  if(save)save.onclick=async()=>{
    save.disabled=true;
    await api.addAdvice(i.name+' · '+(i.review.result?.headline??save.parentElement?.querySelector('h3')?.textContent??'')+' · '+(i.review.result?.craftHint??i.fit.missing?.join(', ')??''));
    jump('equipment');
  };
  const box=document.getElementById('craft-lab');
  if(!box)return;
  const values=draft(s);
  if(values.budget===undefined)values.budget=String(money(s.profile?.budget??'',s.market.currencies.find(x=>x.id==='divine')?.exalted)??'');
  drafts.set(key(s),values);
  if(drafts.size>40)drafts.delete(drafts.keys().next().value!);
  const prices=box.querySelector<HTMLButtonElement>('#load-rates')!;
  prices.onclick=async()=>{prices.disabled=true;try{await api.refreshMarket();}finally{prices.disabled=false;}};
  const update=()=>{
    const g=i.pool?.groups.find(x=>x.group===values.goal);
    const info=box.querySelector<HTMLElement>('#route-info')!;
    const aSlots=i.craft.affixes;
    const open=decision(i).open;
    const groups=i.pool?.groups??[];
    const ex=s.market.currencies.find(x=>x.id==='exalted')?.divine;
    const omen='Omen of '+(g?.side==='Prefix'?'Sinistral':'Dextral')+' Exaltation';
    const price=s.market.currencies.find(x=>x.name===omen)?.divine;
    const sameSide=groups.filter(x=>x.side===g?.side).length;
    if(g&&open&&!i.pool?.unresolved){
      const both=aSlots.openPrefix && aSlots.openSuffix;
      info.textContent='A · Exalted Orb · '+groups.length+t(' aday grup',' candidate groups')+(ex?' · '+num(ex)+' div':'')+
        (both?' / B · '+omen+' + Exalted Orb · '+sameSide+t(' aday grup',' candidate groups')+(price && ex?' · '+num(ex+price)+' div':''):
        t(' · Yalnızca hedef taraf açık. Omen masrafından kaçın.',' · Only the target side is open. Skip the Omen cost.'))+
        t(' Hedef mod garanti değil. Fiyatlar taban maliyetini içermez.',' Target mod is not guaranteed. Prices exclude the base.');
    }else info.textContent='';
    const lines=['A','B'].flatMap(k=>{
      const r=calc(values,k);
      if(!r)return values[k]||values[k+'p']?[k+' · '+t('Bütçe, maliyet ve %0–100 oranını kontrol et.','Check budget, cost and chance (0–100%).')]:[];
      return [k+' · '+(r.buyFirst?t('Hazır al','Buy'):t('En fazla','Stop after')+' '+r.attempts+t(' deneme',' attempts'))+
        '\n'+t('Başarısızlık','Failure')+' '+num((1-r.probability)*100)+'% · '+t('Ortalama harcama','Mean spend')+' '+num(r.capped)+' div'+
        '\nP90 (4096) '+num(r.p90)+' div · '+t('Sınırsız ortalama','Uncapped mean')+' '+num(r.expected)+' div'+
        (r.breakEven===undefined?'':'\n'+t('Hazır fiyatla başabaş','Break-even vs buying')+' '+num(r.breakEven)+'%')];
    });
    const empirical=!!(values.hits||values.total);
    box.querySelector<HTMLInputElement>('[name="Ap"]')!.disabled=empirical;
    if(empirical){
      const sample=values.hits?observed(Number(values.hits),Number(values.total)):undefined;
      lines.unshift(sample?'A · '+num(sample.rate)+'% · Wilson 95% ['+num(sample.low)+'–'+num(sample.high)+'%]':t('Deneme sayısını kontrol et.','Check trial counts.'));
    }
    const a=calc(values,'A'),b=calc(values,'B');
    if(a&&b)lines.unshift(t('Bütçede en yüksek başarı','Highest success within budget')+' · '+(a.probability===b.probability?'A = B':a.probability>b.probability?'A':'B'));
    box.querySelector('output')!.textContent=lines.join('\n\n');
  };
  box.querySelectorAll<HTMLInputElement|HTMLSelectElement>('input,select').forEach(f=>{
    f.value=values[f.name]??'';
    f.oninput=()=>{
      if(f.name==='goal' && values.goal!==f.value){
        box.querySelectorAll<HTMLInputElement>('input').forEach(el=>{
          if(el.name!=='budget'){el.value='';delete values[el.name];}
        });
      }
      values[f.name]=f.value;update();
    };
  });
  update();
}
