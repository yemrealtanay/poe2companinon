import type { AppSnapshot } from '../../shared/ipc';
import { elementalHit, gap, keys, layers, money, rankPlans, resists, sumStats, type Layer, type Plan, type Sheet, type Stat, type Stats } from '../../shared/defence';

type Escape = (s: unknown) => string;
const labels: Record<Stat,string> = {
  fire:'Ateş', cold:'Soğuk', lightning:'Yıldırım', chaos:'Kaos',
  life:'Can', es:'ES', evasion:'Evasion', armour:'Zırh', crit:'Kritik bonus azaltma %', stun:'Stun eşiği',
  speed:'Hareket %', str:'STR', dex:'DEX', int:'INT', spirit:'Spirit',
};
const slots: Record<string,string> = {
  Helm1:'Kask', BodyArmour1:'Gövde', Gloves1:'Eldiven', Boots1:'Bot', Belt1:'Kemer',
  Ring1:'Yüzük 1', Ring2:'Yüzük 2', Amulet1:'Kolye', Offhand1:'Yan el',
};
const fmt = (n: number) => n.toLocaleString('tr-TR',{maximumSignificantDigits:5});
const signed = (n:number) => (n > 0 ? '+' : '') + fmt(n);
const prefix = (character:string) => 'defence-v1:' + encodeURIComponent(character) + ':';
const prices = new Map<string,Record<number,string>>();
export function forgetDefence(character:string) {
  const start = prefix(character);
  for (const key of Object.keys(localStorage)) if (key.startsWith(start)) localStorage.removeItem(key);
  for (const key of prices.keys()) if (key.startsWith(start)) prices.delete(key);
}

function storageKey(s:AppSnapshot) {
  return prefix(s.profile!.character) + s.settings.league;
}
function read(s:AppSnapshot): Record<string,string> {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(s)) ?? '{}');
    if (saved && typeof saved === 'object' && !Array.isArray(saved)) return saved;
  } catch { /* invalid local preferences */ }
  return {};
}
const changes = (stats: Stats) => keys.filter(k => stats[k]).map(k =>
  `<span class="${stats[k]>0?'up':'down'}">${labels[k]} ${signed(stats[k])}</span>`).join(' · ') || 'Ölçülen fark yok';

export function renderDefence(s:AppSnapshot, esc:Escape) {
  if (!s.profile || !s.defence) return '<section><h3>Savunma</h3><p>Önce Ekipman sekmesinde karakter adını kaydet.</p><button id="def-gear">Ekipmanı aç</button></section>';
  const data = s.defence;
  const saved = read(s);
  const stale = saved['fingerprint'] !== undefined && saved['fingerprint'] !== data.fingerprint;
  const costs = prices.get(storageKey(s)) ?? {};
  const worn = Object.entries(data.worn);
  const total = sumStats(Object.values(data.worn));
  const input = (name:string, value:string, hint:string) =>
    `<input type="text" autocomplete="off" aria-label="${esc(name)}" name="${esc(name)}" placeholder="${esc(hint)}" value="${esc(value)}">`;
  return `<div id="defence" data-char="${esc(s.profile.character)}">
    <section><h3>${esc(s.profile.character)} · Savunma</h3>
    <div class="note">${esc(s.settings.league)} · ${worn.length} kayıtlı parça · 1. silah seti, ana silah hariç</div>
    <div class="def-grid">${layers.map(k=>`<div>${labels[k]}<b>${worn.length ? fmt(total[k]) : '—'}</b></div>`).join('')}</div>
    <div class="note">Bunlar yalnızca ekipman katkıları. Pasifler, yüzdelik global çarpanlar, silah, charm ve geçici etkiler dahil değil. Evasion puanı kaçınma yüzdesi değildir.</div>
    <div class="note">Kritik hasar bonusu azaltma · ${total.crit ? '%'+total.crit : 'tespit edilmedi'}<br>
    Sabit stun eşiği katkısı · ${total.stun ? signed(total.stun) : 'tespit edilmedi'}<br>
    Hareket hızı · ${signed(total.speed)}% · Spirit · ${signed(total.spirit)}</div>
    <details><summary>Parça katkıları ve hesap dışı modlar</summary>
    ${worn.map(([slot,g])=>`<p><b>${esc(slots[slot])} · ${esc(g.name)}</b><br>${changes(g.stats)}
      ${g.review.length ? `<br><span class="muted">Elle kontrol · ${esc(g.review.join(' / '))}</span>` : ''}</p>`).join('')}
    <p class="muted">Kayıtsız veya kullanılmayan yuvalar · ${Object.keys(slots).filter(k=>!data.worn[k]).map(k=>slots[k]).join(', ') || 'yok'}</p>
    </details>
    <button id="def-gear">Ekipmanı kaydet veya düzenle</button></section>
    <section><h3>Direnç açıkları</h3>
    <div class="note">Karakter panelindeki sınır öncesi toplamları gir. Örneğin %75 (%92) için 92 yaz. Ceza ve ekipman zaten dahil. Bilmediğini boş bırak.</div>
    ${stale ? '<div class="error">Ekipman değişti. Eski toplamlar kullanılmıyor, yeniden gir.</div>' : ''}
    <table><thead><tr><th>Direnç</th><th>Eşya</th><th>Toplam</th><th>Sınır</th></tr></thead><tbody>
    ${resists.map(k=>`<tr><td>${labels[k]}</td><td>${worn.length ? signed(total[k]) : '—'}</td>
    <td>${input(k,stale ? '' : saved[k] ?? '','?')}</td><td>${input(k+'Cap',stale ? '75' : saved[k+'Cap'] ?? '75','75')}</td></tr>`).join('')}</tbody></table>
    <div id="res-report"></div>
    <details><summary>Kaçınamadığım bir vuruş ne kadar götürür?</summary>
    <div class="note">Tam dolu canını ve varsa kullanılabilir ES’ini karakter panelinden gir. Aynı ham vuruş her element için ayrı hesaplanır. Kaos, zırh, blok, kaçınma, penetrasyon ve diğer etkiler hariç.</div>
    <div class="sim-grid">
      <label>Can${input('hp',stale ? '' : saved['hp'] ?? '','2500')}</label>
      <label>ES${input('shield',stale ? '' : saved['shield'] ?? '','0')}</label>
      <label>Ham vuruş${input('hit',saved['hit'] ?? '5000','5000')}</label>
    </div><div id="def-hit"></div></details></section>
    <section><h3>Hangi eşyayı değiştireyim?</h3>
    <div class="sim-grid"><label>Bütçe · div / ex${input('budget',saved['budget'] ?? s.profile.budget ?? '', '2 div')}</label>
    <label>İkinci öncelik<select name="priority">${layers.map(k=>`<option value="${k}" ${saved['priority']===k?'selected':''}>${labels[k]}</option>`).join('')}</select></label></div>
    <div class="note">Karakter ve lig için bu cihazda kaydedilir. Boş bütçede fiyat sınırı uygulanmaz, satın alma önerisi verilmez.</div>
    ${worn.length ? `<details><summary>Değiştirmek istemediğim parçalar</summary>${worn.map(([slot,g])=>
      `<label class="check"><input type="checkbox" name="lock-${esc(slot)}" ${saved['lock-'+slot]==='1'?'checked':''}> ${esc(slots[slot])} · ${esc(g.name)}</label>`).join('')}</details>` : ''}
    <div id="def-target"></div>
    <h4>Adaylar · son 20 kopyadan</h4>
    <div class="note">İlgilendiğin eşyayı Ctrl+C ile kopyalayıp ${esc(s.settings.overlay.itemHotkey)} tuşuna bas. İlan fiyatını gir, düşen eşya için 0 yaz. Boş bırakırsan varsa yakın ilan medyanı kullanılır. Fiyat girişleri oturumluk.</div>
    ${data.candidates.map(c=>`<label class="def-candidate"><span>${esc(c.name)} · ${esc(c.slots.map(k=>slots[k]).join(' / '))}<small>${esc(c.captured)} · #${c.id}${c.required?' · '+esc(c.required):''}</small></span>
      ${input('price-'+c.id,costs[c.id] ?? '',c.price===undefined ? 'div / ex' : '≈ '+fmt(c.price)+' div')}</label>`).join('')}
    <div id="def-result"></div>
    <div class="note">≈ işareti yakın ilan medyanını gösterir. Aynı anda en fazla iki değişiklik hesaplanır. Özel modlar, eksik bilgiler ve build kayıpları tekli değişimlerde ayrıca gösterilir.</div>
    <div class="note">Önce toplam direnç açığını en çok azaltan, sonra seçilen savunmayı en çok artıran, eşitlikte daha ucuz plan öne çıkar. Tüm direnç puanları eşit ağırlıktadır. Sadece kayıtlı yuvalar karşılaştırılır. Gereksinimleri, DPS ve özel mekanikleri oyunda doğrula.</div>
    </section></div>`;
}

function planCard(p:Plan, sheet:Sheet, s:AppSnapshot, esc:Escape) {
  const delta = p.delta;
  const cost = p.cost;
  const estimated = p.swaps.some(sw=>sw.estimate);
  const rest = cost !== undefined && sheet.budget !== undefined ? sheet.budget-cost : undefined;
  const status = p.over ? 'Bütçe dışı' : cost === undefined ? 'Fiyat gir' : p.risks.length ? 'Kontrol et' :
    p.eligible ? 'Bütçeye uygun' : sheet.budget === undefined ? 'Bütçe gir' : 'Öncelikte kazanç yok';
  return `<article class="def-card"><b>${p.swaps.map(sw=>`${esc(slots[sw.slot])} · ${esc(s.defence!.worn[sw.slot]!.name)} → ${esc(sw.item.name)} #${sw.item.id}`).join('<br>')}</b>
    <div class="${p.eligible?'up':'muted'}">${status} · ${cost===undefined ? '—' : (estimated?'≈ ':'')+fmt(cost)+' div'}${rest===undefined?'':p.over?' · eksik '+fmt(-rest)+' div':' · kalan '+fmt(Math.max(0,rest))+' div'}</div>
    <div>${changes(delta)}</div>
    ${resists.filter(k=>sheet.current[k]!==undefined && delta[k]).map(k=>{
      const after = sheet.current[k]! + delta[k];
      return `<div>${labels[k]} %${sheet.current[k]} → %${after} · ${after<sheet.cap[k] ? (sheet.cap[k]-after)+' açık' : (after-sheet.cap[k])+' yedek'}</div>`;
    }).join('')}
    ${p.risks.length?`<div class="down">${esc(p.risks.join(' · '))}</div>`:''}
    ${p.swaps.map(sw=>sw.item.lostTargets?.[sw.slot]?.length ? `<div class="down">Eksilecek build modları · ${esc(sw.item.lostTargets[sw.slot]!.join(' / '))}</div>` : '').join('')}
    <details><summary>Kaybedilen ve gelen modlar</summary>${p.swaps.map(sw=>{
      const old = s.defence!.worn[sw.slot]!;
      return `<p>${esc(slots[sw.slot])} · ${esc(sw.item.required || 'Gereksinim okunmadı')}</p><p>Çıkan · ${esc(old.lines.join(' / '))}</p><p>Gelen · ${esc(sw.item.lines.join(' / '))}</p>`;
    }).join('')}</details></article>`;
}

export function wireDefence(s:AppSnapshot, esc:Escape, equipment:()=>void) {
  document.getElementById('def-gear')?.addEventListener('click',equipment);
  const root = document.getElementById('defence');
  const data = s.defence;
  if (!root || !data || !s.profile) return;
  const key = storageKey(s);
  const costs = prices.get(key) ?? {};
  for (const id of Object.keys(costs)) if (!data.candidates.some(c=>c.id===Number(id))) delete costs[Number(id)];
  prices.set(key,costs);
  const exalt = s.market.currencies.find(c=>c.id==='exalted')?.divine;
  const rate = s.market.currencies.find(c=>c.id==='divine')?.exalted ?? (exalt && exalt > 0 ? 1/exalt : undefined);
  const report = document.getElementById('res-report')!;
  const target = document.getElementById('def-target')!;
  const results = document.getElementById('def-result')!;
  const fields = Array.from(root.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input,select'));
  const refresh = (save:boolean) => {
    const values:Record<string,string> = { fingerprint:data.fingerprint };
    for (const f of fields) {
      if (f.name.startsWith('price-')) costs[Number(f.name.slice(6))] = f.value;
      else if (f instanceof HTMLInputElement && f.type==='checkbox') values[f.name] = f.checked?'1':'0';
      else values[f.name] = f.value.trim();
    }
    const priority = values['priority'] as Layer;
    const sheet:Sheet = {current:{},cap:{fire:75,cold:75,lightning:75,chaos:75},priority};
    if (s.state.level && s.state.character===s.profile?.character) sheet.level = s.state.level;
    sheet.locked = Object.keys(data.worn).filter(slot=>values['lock-'+slot]==='1');
    const hitBox = document.getElementById('def-hit')!;
    hitBox.textContent = '';
    const budget = money(values['budget'] ?? '',rate);
    if (budget !== undefined) sheet.budget = budget;
    results.textContent = '';
    target.textContent = '';
    const warnings:string[] = [];
    for (const k of resists) {
      const limit = Number(values[k+'Cap']);
      const n = Number(values[k]);
      if (!Number.isInteger(limit) || limit < 1 || limit > 90 ||
          (values[k] && (!Number.isInteger(n) || n < -999 || n > 999))) {
        report.textContent = labels[k]+' için toplamı tam sayı, sınırı 1–90 arasında gir.';
        return;
      }
      sheet.cap[k] = limit;
      if (values[k]) sheet.current[k] = n;
    }
    if (save) {
      try { localStorage.setItem(key,JSON.stringify(values)); }
      catch { warnings.push('Yerel kayıt yapılamadı.'); }
    }
    const known = resists.filter(k=>sheet.current[k]!==undefined).sort((a,b)=>gap(sheet,b)!-gap(sheet,a)!);
    const deficits = known.filter(k=>gap(sheet,k)! > 0);
    if (known.length < 4) warnings.push('Eksik dirençler sıralamaya dahil edilmedi.');
    report.innerHTML = known.map(k=>{
      const now = sheet.current[k]!;
      const missing = gap(sheet,k)!;
      const reduction = missing ? 100 * missing / (100-now) : 0;
      return `<div class="def-meter"><span>${labels[k]}</span><progress max="${sheet.cap[k]}" value="${Math.max(0,Math.min(sheet.cap[k],now))}"></progress>
      <span class="${missing?'down':'up'}">${missing ? missing+' açık' : '+'+(now-sheet.cap[k])+' yedek'}</span></div>
      ${missing ? `<div class="note">Sınıra ulaşınca aynı türden 1.000 ham hasar ${(100-now)*10} → ${(100-sheet.cap[k])*10} (%${fmt(reduction)} daha az).</div>` : ''}`;
    }).join('') + '<div class="note">Sadece direnç etkisi. Penetrasyon ve diğer azaltmalar hariç. '+esc(warnings.join(' '))+'</div>';
    const hp = Number(values['hp']);
    const es = Number(values['shield']);
    const hit = Number(values['hit']);
    const elements = known.filter(k=>k!=='chaos');
    if (hp>0 && es>=0 && hit>0 && elements.length && [hp,es,hit].every(Number.isSafeInteger)) {
      hitBox.innerHTML = elements.map(k=>{
        const h = elementalHit(hp+es,sheet.current[k]!,sheet.cap[k],hit)!;
        return `<p>${labels[k]} · ${fmt(h.taken)} hasar · <span class="${h.left>0?'up':'down'}">${h.left>0?fmt(h.left)+' kalır':'havuz tükenir'}</span><br>Havuzu tüketen ham vuruş ≈ ${fmt(h.threshold)}</p>`;
      }).join('');
    } else hitBox.textContent = 'Can, pozitif ham vuruş ve en az bir element direnci gir.';
    if (values['budget'] && budget===undefined) target.innerHTML = '<div class="error">Bütçeyi 2 div veya 150 ex biçiminde gir. Ex için Market kurunu yenile.</div>';
    if (rate) target.innerHTML += `<div class="note">1 div ≈ ${fmt(rate)} ex · ${esc(s.market.updatedAt ?? '')}</div>`;
    const worn = Object.entries(data.worn);
    const weak = worn.filter(([slot,g])=>!sheet.locked?.includes(slot) && !g.unique && !g.review.length)
      .sort((a,b)=>{
        const burden = (g:typeof a[1])=>known.reduce((n,k)=>n+Math.max(0,g.stats[k]-Math.max(0,sheet.current[k]!-sheet.cap[k])),0);
        return burden(a[1])-burden(b[1]) || a[1].stats[priority]-b[1].stats[priority];
      });
    if (!worn.length) target.innerHTML += '<p>Karşılaştırma için önce giydiğin parçaları Ekipman’a kaydet.</p>';
    else if (weak.length && known.length) {
      const [slot,g] = weak[0]!;
      const missingBuild = s.equipment.find(e=>e.slot===slot)?.missing ?? [];
      const need = known.map(k=>({k,min:sheet.cap[k]-sheet.current[k]!+g.stats[k]})).filter(x=>x.min>0);
      target.innerHTML += `<div class="def-card"><b>İlk arama · ${esc(slots[slot])} / ${esc(g.name)}</b>
      <div>${deficits.length ? 'En büyük açık · '+labels[deficits[0]!]+' '+gap(sheet,deficits[0]!) : 'Girilen dirençler sınırda veya üstünde.'}</div>
      <div>${need.length ? 'Tüm girilen sınırları tek değişimle tutturmak için yeni parçada gereken toplam · '+need.map(x=>labels[x.k]+' +'+x.min+'%').join(' · ') : 'Direnç yedeği bu parçayı karşılıyor.'}</div>
      <div>${labels[priority]} katkısı en az ${fmt(g.stats[priority])}</div>
      ${missingBuild.length ? `<div>Build hedefinde eksik · ${esc(missingBuild.slice(0,3).join(' / '))}</div>` : ''}
      <div class="note">Direnç sınırlarını korumak için en az puanı geri koyman gereken parça. Eşitlikte seçilen katkısı daha düşük olan önde. Bir arama hedefidir, piyasada bulunacağı garanti edilmez.</div></div>`;
    }
    const {best,plans,value,stretch} = rankPlans(data,sheet,costs,rate);
    const invalid = data.candidates.filter(c=>costs[c.id]?.trim() && money(costs[c.id]!,rate)===undefined);
    if (invalid.length) target.innerHTML += '<p class="error">Fiyatı kontrol et · '+esc(invalid.map(c=>c.name).join(', '))+' (div / ex)</p>';
    if (sheet.locked.length) target.innerHTML += '<div class="note">Sabit yuvalar · '+esc(sheet.locked.map(k=>slots[k]).join(', '))+'</div>';
    const unmatched = data.candidates.filter(c=>!c.slots.some(slot=>data.worn[slot]));
    results.innerHTML = (unmatched.length?`<div class="note">Giyili karşılık eksik · ${esc(unmatched.map(c=>c.name).join(', '))}</div>`:'') +
      (best ? `<h4>En iyi savunma planı · ${best.closed} puan açık kapanıyor</h4>${planCard(best,sheet,s,esc)}` :
      plans.length ? '<p>Bu verilerle bütçeye uyan ve ek risk işareti taşımayan bir yükseltme yok.</p>' : '') +
      (value && best && value !== best && value.cost! < best.cost! ?
        `<h4>Daha ekonomik · ${fmt(best.cost!-value.cost!)} div cepte kalır</h4>${planCard(value,sheet,s,esc)}` : '') +
      (!best && stretch ? `<h4>Bütçe üstündeki en yakın tekli seçenek</h4>${planCard(stretch,sheet,s,esc)}` : '') +
      (plans.length ? `<details><summary>Tüm tekli değişimler (${plans.length})</summary>${plans.map(p=>planCard(p,sheet,s,esc)).join('')}</details>`:'');
  };
  for (const f of fields) f.oninput = () => refresh(true);
  refresh(false);
}
