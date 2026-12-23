import { keys, gap, resists, type Sheet, type Stat } from '../../shared/defence';
import { byGain, verifiedOffer, findUpgrades, parseLimit, tradeLink, type CheckResult, type Upgrade } from '../../shared/upgrades';
import type { AppSnapshot } from '../../shared/ipc';

type Escape = (s:unknown)=>string;
const cache = new Map<string,{result:CheckResult; at:number}>();
const fmt = (n:number) => n.toLocaleString(document.documentElement.lang==='en'?'en-US':'tr-TR',{maximumSignificantDigits:6});
export function finderControls(v:Record<string,string>) {
  return `<div class="sim-grid"><label>Arama hedefi<select name="finder-mode">
    <option value="focus">En büyük açığı azalt</option>
    <option value="all" ${v['finder-mode']==='all'?'selected':''}>Tüm açıkları kapat</option>
    <option value="layer" ${v['finder-mode']==='layer'?'selected':''}>İkinci önceliği artır</option>
  </select></label>
  <label>Hedef artış<input name="finder-gain" type="text" inputmode="numeric" placeholder="Otomatik" value="${/^\d{1,4}$/.test(v['finder-gain']??'')?v['finder-gain']:''}"></label></div>
  <label class="check"><input type="checkbox" name="finder-buyout" ${v['finder-buyout']==='1'?'checked':''}> Yalnızca anında satın alma</label>
  <label class="check"><input type="checkbox" name="finder-corrupt" ${v['finder-corrupt']==='1'?'checked':''}> Corrupted ilanları da göster</label>
  <div class="note">Unique ve sabit yuvalar aranmaz. Sınır öncesi dirençler boşsa mevcut direnç katkıları korunur.</div>`;
}

export function wireFinder(box:HTMLElement,s:AppSnapshot,sheet:Sheet,costs:Record<number,string>,
    rate:number|undefined,values:Record<string,string>,labels:Record<Stat,string>,slots:Record<string,string>,esc:Escape) {
  const limit=parseLimit(values['budget']??'');
  if (!limit || !s.defence) {
    box.textContent='Trade araması için pozitif bir bütçe gir. Örnek: 2 div veya 120 ex.';
    return;
  }
  const mode=values['finder-mode']==='all'?'all':values['finder-mode']==='layer'?'layer':'focus';
  const layer=mode==='layer'||!resists.some(k=>(gap(sheet,k)??0)>0);
  const auto=layer?{life:20,armour:100,evasion:100,es:30}[sheet.priority]:15;
  const gain=values['finder-gain']?Number(values['finder-gain']):auto;
  if ((layer||mode!=='all') && (!Number.isInteger(gain)||gain<1||gain>9999)) {
    box.textContent='Hedef artış için 1–9999 arası tam sayı gir veya otomatik seçim için boş bırak.';
    return;
  }
  const list=findUpgrades(s.defence,sheet,costs,rate,{limit,mode,gain,
    instant:values['finder-buyout']==='1',uncorrupted:values['finder-corrupt']!=='1'});
  if (!list.length) {
    box.textContent='Uygun yuva yok. Ekipmanı kaydet, sabit yuvaları veya seçilen savunma türünü kontrol et.';
    return;
  }
  const league=s.settings.league;
  const unit=limit.currency==='divine'?'div':'ex';
  const key=(u:Upgrade)=>JSON.stringify([league,u.spec]);
  const read=(u:Upgrade)=>{
    const entry=cache.get(key(u));
    return entry && Date.now()-entry.at<120000 ? entry.result : undefined;
  };
  const sample=Array.from(new Map(list.map(u=>[key(u),u])).values()).slice(0,3);
  const describe=(u:Upgrade,primary:boolean)=>{
    const r=read(u);
    const pick=verifiedOffer(u,r,sheet);
    const differences=pick ? keys.filter(k=>pick.delta[k]).map(k=>labels[k]+' '+(pick.delta[k]>0?'+':'')+pick.delta[k]).join(' · ') : '';
    const summary=keys.filter(k=>u.spec.minimum[k]>0).map(k=>labels[k]+' ≥ '+u.spec.minimum[k]).join(' · ');
    const wanted=s.equipment.find(e=>e.slot===u.slot)?.missing??[];
    const evidence=r ? (r.count ? `${fmt(r.count)} ilan${r.first!==undefined?' · ilk ilan '+fmt(r.first)+' '+unit:''}` : 'Eşleşme yok · hedef artışı veya filtreleri değiştir') : 'Piyasa kontrol edilmedi';
    return `<article class="def-card finder-card">
      <b>${primary?'Önce ':''}${esc(slots[u.slot])} · ${esc(u.old.name)}</b>
      <div class="up">${u.layer ? labels[u.layer]+' hedefi +'+u.benefit : u.closed+' puan direnç açığı kapanması hedefleniyor'}</div>
      <div>${esc(summary)}</div>
      <div class="note">${esc(evidence)}${u.match?' · bütçede kopyalanmış aday #'+u.match.swaps[0]!.item.id:''}</div>
      ${pick ? `<div class="finder-offer"><b>${esc(pick.offer.name)} · ${fmt(pick.offer.price)} ${unit}</b>
        <div>Kalan ${fmt(Math.max(0,limit.max-pick.offer.price))} ${unit} · ${pick.closed} puan açık kapanıyor</div>
        <div>${esc(differences)}</div>
        <details><summary>İlan modları ve gereksinimler</summary>${esc(pick.offer.required || 'Gereksinim bilinmiyor')}<br>${esc(pick.offer.lines.join(' / '))}</details></div>` :
        r?.count ? '<div class="note">İlk örneklerde mevcut değerlerle doğrulanan yükseltme yok. İlanları elle incele.</div>' : ''}
      ${u.old.review.length?`<div class="down">Elle kontrol · ${esc(u.old.review.join(' / '))}</div>`:''}
      ${wanted.length?`<div class="note">Ayrıca kontrol et · ${esc(wanted.slice(0,3).join(' / '))}</div>`:''}
      <button class="${primary?'primary':''}" data-upgrade="${list.indexOf(u)}">Trade’de aç ↗ · en çok ${fmt(limit.max)} ${unit}</button>
    </article>`;
  };
  const draw=(message='')=>{
    // Prefer observed results. Never report a zero-result or untested filter as a confirmed upgrade.
    const available=list.filter(u=>(read(u)?.count??0)>0).sort((a,b)=>
      Number(!!a.old.review.length)-Number(!!b.old.review.length) ||
      (read(a)?.first??Infinity)-(read(b)?.first??Infinity) || a.burden-b.burden);
    const verified=available.flatMap(u=>{
      const pick=verifiedOffer(u,read(u),sheet);
      return pick ? [{u,...pick}] : [];
    }).sort(byGain);
    const first=verified[0]?.u??available[0]??list.find(u=>!read(u))??list[0]!;
    const rest=list.filter(u=>u!==first);
    const primary=!!verified.length || !read(first);
    box.innerHTML=`<div class="note">${esc(league)} · Rare · ${first.spec.instant?'anında':'anında veya yüz yüze'}${first.spec.uncorrupted?' · bozulmamış':''}${sheet.level?' · seviye ≤ '+sheet.level:''}</div>
      ${describe(first,primary)}
      <div class="note">${verified.length?'İlk 5 ilanda bütçeye uyan örnekler arasında önce kapanan açık, sonra seçilen savunma kazancı ve son olarak düşük fiyat öne çıkar.':available.length?'İlan var ama savunma kazancı doğrulanamadı. İlk fiyatı daha düşük olan arama önde.':primary?'Arama sırası kopyalanan uygun adayları ve korunması gereken statları dikkate alır. Bütçe ilan fiyatının üst sınırıdır.':'Kontrol edilen aramalarda sonuç yok. Bütçeyi artır veya hedefi daralt.'}</div>
      <button id="check-upgrades">${sample.length===1?'Piyasayı kontrol et':'İlk '+sample.length+' aramayı karşılaştır'}</button>
      <div id="finder-status" role="status" class="note">${esc(message)}</div>
      ${rest.length?`<details><summary>Diğer yuvalar (${rest.length})</summary>${rest.map(u=>describe(u,false)).join('')}</details>`:''}
      <div class="note">Sadece seçilen para birimindeki ilanlar. Trade savunmayı maksimum kaliteyle hesaplayabilir. İlanı kopyalayıp gerçek değerleri ve build modlarını aşağıda karşılaştır. Kontrol sonuçları 2 dakika önbelleğe alınır.</div>`;
    const status=box.querySelector<HTMLElement>('#finder-status')!;
    const run=async (requests:Upgrade[],open?:Upgrade)=>{
      const buttons=box.querySelectorAll<HTMLButtonElement>(open?'button':'#check-upgrades');
      buttons.forEach(b=>b.disabled=true);
      status.textContent='Trade sorgulanıyor…';
      try {
        const pending=requests.filter(u=>!read(u));
        let message='';
        if (pending.length) {
          const task=window.companion.checkUpgrades(league,pending.map(u=>u.spec));
          // Browser-side query when the API is busy or asks the application to wait.
          const reply=open ? await Promise.race([task,new Promise<Awaited<typeof task>>(resolve=>
            setTimeout(()=>resolve({results:[],error:'Trade sitesi filtrelerle açıldı.'}),3500))]) : await task;
          reply.results.forEach((result,i)=>cache.set(key(pending[i]!),{result,at:Date.now()}));
          while(cache.size>60) cache.delete(cache.keys().next().value!);
          message=reply.error??'';
        }

        if (open) await window.companion.openExternal(tradeLink(league,open.spec,read(open)?.id));
        if (box.isConnected) draw(message);
        else document.dispatchEvent(new Event('finder-ready'));
      } catch {
        if (box.isConnected) {
          buttons.forEach(b=>b.disabled=false);
          status.textContent='Trade açılamadı. Bağlantını ve varsayılan tarayıcıyı kontrol et.';
        }
      }
    };
    box.querySelector<HTMLButtonElement>('#check-upgrades')!.onclick=()=>void run(sample);
    for (const b of box.querySelectorAll<HTMLButtonElement>('[data-upgrade]')) {
      const item=list[Number(b.dataset['upgrade'])]!;
      b.onclick=()=>void run([item],item);
    }
  };
  box.addEventListener('finder-repaint',()=>draw());
  draw();
}
document.addEventListener('finder-ready',()=>document.getElementById('finder-active')?.dispatchEvent(new Event('finder-repaint')));
