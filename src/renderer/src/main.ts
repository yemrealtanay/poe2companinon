import {temple,wireTemple} from './temple';
import {addGear,gearPrice,receive,rewards,wireRewards} from './rewards';
import { dashboard, intake, loot, lab, wireCoach, aiContext, recordDeath } from './coach';
import { fallbackLeagues } from '../../shared/leagues';
import { setLanguage } from './language';
import { campaign, guide } from '../../shared/campaign';
import { tradeForm, wireTrade } from './tradeEditor';
import { renderDefence, wireDefence, forgetDefence } from './defence';
import { chatSummary, scenarioForm, wireCopy, wireScenario } from './tools';
import { priceEvidence } from '../../shared/evidence';
import type { AppSnapshot, FocusId, ItemPriceView, ItemView, SourceStatus, UpdateView } from '../../shared/ipc';

type Tab = 'temple' | 'rewards' | 'campaign' | 'defence' | 'status' | 'item' | 'equipment' | 'reads' | 'market' | 'settings';

const api = window.companion;
const content = document.getElementById('content')!;
let snap: AppSnapshot | null = null;
/** Pointer is over the title bar (see the click-through handlers at the end). */
let overTitlebar = false;
let tab: Tab = 'status';
let settingsMessage = '';
let extensionMessage = '';
let extensionPath = '';
let equipResult = '';
let profileMessage = '';
/** Second click needed before the profile is deleted. */
let confirmReset = false;
/** <details> blocks the user opened, kept open across re-renders. */
const openDetails = new Set<string>();

const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const STATUS_TEXT: Record<SourceStatus, string> = {
  reading: 'okunuyor',
  'not-found': 'bulunamadı',
  'not-configured': 'ayarlanmadı',
  idle: 'boş',
  error: 'hata',
};
const statusBadge = (s: SourceStatus) => `<span class="status-${s}">● ${STATUS_TEXT[s]}</span>`;

function renderStatus(s: AppSnapshot): string {
  const st = s.state;
  const who = st.character
    ? `${esc(st.character)} <span class="muted">${esc(st.characterClass ?? '')}</span> — seviye ${esc(st.level ?? (s.settings.language === 'en' ? 'no level record' : 'kayıt bulunamadı'))}`
    : '<span class="muted">Henüz karakter olayı görülmedi (seviye atlayınca görünür).</span>';
  const zone = st.zoneName || st.areaId ? `${esc(st.zoneName ?? st.areaId)} <span class="muted">${st.areaLevel ? `alan seviyesi ${st.areaLevel}` : ''}</span>` : '—';
  const build = s.build
    ? `<section><h3>Hedef build</h3>
        <div>${esc(s.build.name)} <span class="muted">${esc(s.build.ascendancy ?? '')}</span></div>
        <div class="muted">${esc(s.build.fileName)} · ${s.build.passiveCount} pasif${st.level ? ` (seviye ${st.level} için)` : ''}</div>
        <ul>${s.build.skills
          .slice(0, 12)
          .map((k) => `<li>${esc(k.name)}${k.supports.length ? ` <span class="muted">+ ${k.supports.map(esc).join(', ')}</span>` : ''}</li>`)
          .join('')}</ul>
      </section>`
    : `<section><h3>Hedef build</h3><div class="muted">${esc(s.buildError ?? 'Build Planner dosyası yüklenmedi.')}</div></section>`;
  const activity = s.activity.length
    ? `<ul class="activity">${s.activity
        .slice(0, 25)
        .map((a) => `<li><time>${esc(a.timestamp.slice(11))}</time>${esc(a.text)}</li>`)
        .join('')}</ul>`
    : '<div class="muted">Olay yok.</div>';
  return `
    <section><h3>Karakter</h3>
      <dl>
        <dt>Karakter</dt><dd>${who}</dd>
        <dt>Bölge</dt><dd>${zone}</dd>
        <dt>AFK</dt><dd>${st.afk ? 'açık' : 'kapalı'}</dd>
        <dt>Ölüm</dt><dd>${st.deaths} <span class="muted">(okunan log aralığında)</span></dd>
      </dl>
    </section>
    ${build}
    <section><h3>Son olaylar</h3>${activity}</section>
    <section><h3>Yapay zeka</h3><div class="muted">${
      s.aiAvailable
        ? s.settings.language==='en' ? `In-app advice enabled (${esc(MODEL_NAMES[s.settings.ai.model])}). Only requested when you click the review button.` : `Uygulama içi yorum açık (${esc(MODEL_NAMES[s.settings.ai.model])}). Yalnızca “Companion yorumu al”a bastığında çağrılır.`
        : 'Uygulama içi yorum için API anahtarı yok. Claude Desktop kullanıyorsan Ayarlar → “Eklenti dosyasını hazırla”.'
    }</div></section>`;
}

const MODEL_NAMES: Record<AppSnapshot['settings']['ai']['model'], string> = {
  'gpt-5-mini': 'OpenAI · GPT-5 mini',
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
};
/** Rough cost of one review (~3k input, ~1.5k output tokens incl. thinking). */
const REVIEW_COST: Record<AppSnapshot['settings']['ai']['model'], string> = {
  'gpt-5-mini': '~$0.004',
  'claude-opus-5-5': '~$0.04',
  'claude-sonnet-5-5': '~$0.02',
  'claude-haiku-5-5': '~$0.001',
};

const VERDICT_FIT: Record<ItemView['fit']['verdict'], [string, string]> = {
  'same-unique': ['good', 'Planlanan unique'],
  strong: ['good', 'Build’e uygun'],
  partial: ['mid', 'Kısmen uygun'],
  weak: ['bad', 'Uymuyor'],
  'no-slot': ['none', 'Slot yok'],
  'no-build': ['none', 'Build yok'],
};
const VERDICT_REVIEW: Record<string, [string, string]> = {
  use: ['good', 'Kullan'],
  keep: ['mid', 'Sakla'],
  sell: ['good', 'Sat'],
  craft: ['mid', 'Craft’la'],
  vendor: ['bad', 'Vendorla'],
};
const badge = ([cls, text]: [string, string]) => `<span class="badge badge-${cls}">${esc(text)}</span>`;

function details(key: string, summary: string, body: string): string {
  return `<details data-key="${esc(key)}"${openDetails.has(key) ? ' open' : ''}><summary>${summary}</summary>${body}</details>`;
}

function chaosText(d?: number, rate?: number): string {
  return d !== undefined && rate && rate > 0 && Number.isFinite(d * rate) ? ' · ≈ ' + fmt(d * rate) + ' chaos' : '';
}

function renderCampaign(s: AppSnapshot): string {
  const en = s.settings.language === 'en';
  const zone = s.state.zoneName;
  const active = campaign(zone);
  const status = !zone ? (en ? 'Waiting for an area in Client.txt' : 'Client.txt içinde bölge bilgisi bekleniyor')
    : active ? (en ? 'Current area' : 'Bulunduğun bölge')
    : (en ? 'No guide entry for this area' : 'Bu bölge için rehber kaydı yok');
  const rows = [...guide].map(([name, hint]) => {
    const title = name.replace(/(^| )\w/g, c => c.toUpperCase());
    return '<section class="quest"><h3>'+esc(title)+'</h3><div>'+esc(hint)+'</div></section>';
  });
  return '<h3>Campaign · '+esc(zone ?? 'Client.txt')+'</h3><div>'+status+'</div>'+
    (active ? '<section class="quest">'+esc(active)+'</section>' : '')+
    '<div class="note">Ödülün alınıp alınmadığı izlenmiyor.</div><h3>'+
    (en ? 'All areas' : 'Tüm bölgeler')+' · '+rows.length+'</h3>'+rows.join('');
}

function divText(d: number | undefined, exPerDiv: number | undefined): string {
  if (d === undefined) return '—';
  if (d >= 1 || !exPerDiv) return `${fmt(d)} div`;
  return `${fmt(d * exPerDiv)} ex <span class="muted">(${fmt(d)} div)</span>`;
}

const RISK: Record<string, [string, string]> = {
  safe: ['good', 'güvenli'],
  random: ['mid', 'rastgele'],
  irreversible: ['bad', 'geri alınamaz'],
};

function renderCraft(item: ItemView): string {
  const c = item.craft;
  if (c.stage === 'unsupported') return '';
  const steps = c.steps
    .map((st, i) => `<li><b>${esc(st.action)}</b> ${badge(RISK[st.risk] ?? ['none', st.risk])}<div class="muted">${esc(st.why)}</div></li>`.replace('<li>', `<li value="${i + 1}">`))
    .join('');
  const parts: string[] = [`<div>${esc(c.headline)}</div>`];
  if (c.affixes.known && c.stage !== 'normal' && c.stage !== 'unique') {
    parts.push(`<div class="muted">Ön ek ${c.affixes.prefixes}/${c.affixes.max / 2}, son ek ${c.affixes.suffixes}/${c.affixes.max / 2}</div>`);
  }
  if (c.wanted && c.wanted.missing.length) parts.push(`<div class="muted">Hedefte eksik: ${esc(c.wanted.missing.slice(0, 4).join('; '))}</div>`);
  if (steps) parts.push(`<ol class="craft">${steps}</ol>`);
  const notes = c.notes.length ? details(`craft-notes-${item.id}`, 'Notlar', `<ul>${c.notes.map((n) => `<li class="muted">${esc(n)}</li>`).join('')}</ul>`) : '';
  return `<section><h3>Craft koçu</h3>${parts.join('')}${notes}
    ${['normal','magic','rare','unique'].includes(c.stage) ? details('sim-' + item.id, 'Craft simülatörü · bütçe ve satın alma kıyası', scenarioForm) : ''}</section>`;
}

function renderPrice(item: ItemView, s: AppSnapshot): string {
  const p = item.price;
  const exPerDiv =
    (p.result?.kind === 'trade' ? p.result.exaltedPerDivine : undefined) ?? s.market.currencies.find((c) => c.id === 'divine')?.exalted;
  const rate = p.result?.kind === 'trade' ? p.result.chaosPerDivine :
    p.result?.kind === 'ninja' && p.result.chaos ? p.result.chaos / p.result.divine : undefined;
  const button = `<button data-price="${item.id}">${p.status === 'idle' ? 'Hızlı fiyat' : 'Hızlı fiyatı yenile'}</button>`;
  if (p.status === 'idle') {
    const why = s.settings.autoPrice ? 'Atlandı (daha yeni eşya geldi).' : 'Otomatik fiyat kapalı.';
    return `<div class="row">${button}<span class="muted">${why}</span></div>`;
  }
  if (p.status === 'loading') return '<div class="muted">Fiyata bakılıyor…</div>';
  if (p.status === 'error') return `<div class="error note">${esc(p.error)}</div><div class="row">${button}</div>`;
  const r = p.result as ItemPriceView;
  if (r.kind === 'unpriced') return `<div class="muted">${esc(r.reason)}</div>`;
  if (r.kind === 'ninja') {
    const ex = r.exalted !== undefined ? `${fmt(r.exalted)} ex` : '';
    return `<dl>
      <dt>Birim</dt><dd>${fmt(r.divine)} div ${ex ? `<span class="muted">· ${ex}</span>` : ''}${chaosText(r.divine,rate)}</dd>
      ${r.stackDivine !== undefined ? `<dt>Yığın</dt><dd>${divText(r.stackDivine, r.divine > 0 && r.exalted ? r.exalted / r.divine : exPerDiv)}${chaosText(r.stackDivine,rate)}</dd>` : ''}
      ${r.change7d !== undefined ? `<dt>7 gün</dt><dd class="${r.change7d >= 0 ? 'up' : 'down'}">${r.change7d >= 0 ? '+' : ''}${r.change7d.toFixed(1)}%</dd>` : ''}
    </dl><div class="note">poe.ninja · ${esc(r.overview)} · ${esc(p.at ?? '')}</div>`;
  }
  const evidence = priceEvidence(r);
  const listings = r.listings
    .map((l) => `<li>${fmt(l.amount)} ${esc(l.currency)}${l.duplicateSeller ? " (aynı satıcı, hariç)" : ""}${l.divine !== undefined ? ` <span class="muted">≈ ${fmt(l.divine)} div${l.currency === 'chaos' ? '' : chaosText(l.divine,rate)}</span>` : ''}</li>`)
    .join('');
  return `<dl>
      <dt>En ucuz</dt><dd>${divText(r.minDivine, exPerDiv)}${chaosText(r.minDivine,rate)}</dd>
      <dt>Medyan (${evidence.count}/${r.listings.length} ilan)</dt><dd>${divText(r.medianDivine, exPerDiv)}${chaosText(r.medianDivine,rate)}</dd>
      <dt>İlan</dt><dd>${r.total}${r.total === 0 ? ' <span class="muted">— benzer ilan yok; filtreler fazla sıkı olabilir</span>' : ''}</dd>
    </dl>
    ${evidence.band ? `<div>En ucuz ilanların ortadaki %50’si · ${divText(evidence.band.low, exPerDiv)} – ${divText(evidence.band.high, exPerDiv)}</div>` : ''}
    ${item.rarity === 'Rare' || item.rarity === 'Unique' ? `<div class="note">${esc(r.league ?? s.settings.league)} · ${r.statCount ?? 0} stat filtresi · ${evidence.near} yakın ilan (explicit değerler ±%${item.rarity === 'Unique' ? 10 : 20}, aynı corruption durumu)</div>
      ${evidence.guide ? `<h4>İlan başlangıç fiyatı</h4><dl>
        <dt>Rekabetçi · %25</dt><dd>${divText(evidence.guide.quick, exPerDiv)}</dd>
        <dt>Orta · %50</dt><dd>${divText(evidence.guide.typical, exPerDiv)}</dd>
        <dt>Beklerim · %75</dt><dd>${divText(evidence.guide.patient, exPerDiv)}</dd>
      </dl><div class="note">Yakın ilanların yüzdelikleri. Soket, rune, taban savunması ve açık mod yerlerini ayrıca kontrol et.</div>` :
      '<div class="note">Satış önerisi için en az 5 yakın ilan, dar fiyat aralığı ve eksiksiz arama gerekiyor.</div>'}` : ''}
    ${evidence.notes.map(n => `<div class="note">${esc(n)}</div>`).join('')}
    ${r.relaxed ? `<div class="note">Count ≥ ${r.relaxed.min} / ${r.relaxed.of}</div>` : ''}
    <div class="row"><button data-open="${esc(r.url)}">Trade sitesinde aç</button>${button}</div>
    ${details(`search-${item.id}`, 'Neye göre arandı?', `<ul>${r.searched.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>${
      r.unmatched.length ? `<div class="muted">Eşleşmeyen modlar (aramaya girmedi):</div><ul>${r.unmatched.map((x) => `<li class="muted">${esc(x)}</li>`).join('')}</ul>` : ''
    }`)}
    ${listings ? details(`listings-${item.id}`, 'İlanlar', `<ul>${listings}</ul>`) : ''}
    <div class="note">Resmi trade sitesi · çevrimiçi ilanlar, ucuzdan pahalıya · ${esc(p.at ?? '')}. Fiyatlar ilan fiyatıdır, satış değil.</div>`;
}

function renderReview(item: ItemView, s: AppSnapshot): string {
  const r = item.review;
  const model = s.settings.ai.model;
  if (!s.aiAvailable) {
    return `<div class="note">Uygulama içi yorum için API anahtarı gerekir. Anahtar yoksa: Claude Desktop’ta PoE2 Companion eklentisini kur (Ayarlar → “Eklenti dosyasını hazırla”) ve sohbette <b>“son eşyamı yorumla”</b> de; Claude bu eşyayı, build’ini ve fiyatı görür.</div>`;
  }
  const button = `<div class="row"><button data-review="${item.id}" class="primary">Companion yorumu al</button><span class="muted">${esc(MODEL_NAMES[model])} · ${REVIEW_COST[model]}</span></div>`;
  if (r.status === 'idle') return button;
  if (r.status === 'loading') return '<div class="muted">Companion düşünüyor… (birkaç saniye ile bir dakika arası)</div>';
  if (r.status === 'error') return `<div class="error note">${esc(r.error)}</div>${button}`;
  const v = r.result!;
  return `<div class="review">
      <div>${badge(VERDICT_REVIEW[v.verdict] ?? ['none', v.verdict])} <b>${esc(v.headline)}</b></div>
      ${v.reasons.length ? `<ul>${v.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <dl>
        <dt>Build</dt><dd>${esc(v.buildFit)}</dd>
        <dt>Fiyat</dt><dd>${esc(v.priceNote)}</dd>
        ${v.craftHint ? `<dt>Craft</dt><dd>${esc(v.craftHint)}</dd>` : ''}
      </dl>
      <div class="note">${esc(v.model)} · $${v.costUsd.toFixed(4)} · ${esc(r.at ?? '')}</div>
    </div>${button}`;
}

const VERDICT_CMP: Record<ItemView['vsEquipped'][number]['verdict'], [string, string]> = {
  upgrade: ['good', 'Daha iyi'],
  downgrade: ['bad', 'Daha kötü'],
  sidegrade: ['mid', 'Artı/eksi'],
  same: ['none', 'Giyili olan bu'],
};

function signed(n: number | undefined): string {
  if (n === undefined) return '';
  const a = Math.abs(n);
  return `${n > 0 ? '+' : '−'}${Number.isInteger(a) ? a : a.toFixed(1)}`;
}

function renderVsEquipped(item: ItemView, s: AppSnapshot): string {
  if (item.equipSlots.length === 0) return '';
  const cmp = item.vsEquipped
    .map((c) => {
      const lines = [
        ...c.better.map((d) => `<li class="up">${esc(d.text)} <span class="muted">(${signed(d.delta)})</span></li>`),
        ...c.worse.map((d) => `<li class="down">${esc(d.text)} <span class="muted">(${signed(d.delta)})</span></li>`),
        ...c.onlyItem.map((t) => `<li class="up">+ ${esc(t)} <span class="muted">(yalnız bunda)</span></li>`),
        ...c.onlyEquipped.map((t) => `<li class="down">− ${esc(t)} <span class="muted">(yalnız giyilide)</span></li>`),
      ];
      return `<div>${badge(VERDICT_CMP[c.verdict])} ${esc(c.summary)}</div>${
        lines.length ? details(`cmp-${item.id}-${c.slot}`, 'Stat stat', `<ul>${lines.join('')}</ul>`) : ''
      }`;
    })
    .join('');
  const none = item.vsEquipped.length
    ? ''
    : `<div class="muted">Bu slotta kayıtlı giyili eşya yok. Karakter panelinde giydiğin eşyada Ctrl+C, sonra <b>${esc(s.settings.overlay.equipHotkey)}</b>.</div>`;
  const options = item.equipSlots
    .map((o) => `<option value="${esc(o.slot)}">${esc(o.label)}${o.current ? ' (şu an bu)' : o.occupied ? ` — yerine: ${esc(o.occupied)}` : ' (boş)'}</option>`)
    .join('');
  const equipRow = s.profile
    ? `<div class="row"><select id="sel-equip">${options}</select><button data-equip="${item.id}">Giydiğim olarak kaydet</button></div>${
        equipResult ? `<div class="note">${esc(equipResult)}</div>` : ''
      }`
    : '<div class="note">Karakter henüz bilinmiyor; Ekipman sekmesinden adını gir.</div>';
  return `<section><h3>Giyili olana göre</h3>${cmp}${none}${equipRow}
    <div class="note">Kaba, kural tabanlı kıyas: statları tek tek sayar, birbirine karşı tartmaz. Tartı için Companion yorumu ya da Claude Desktop.</div></section>`;
}

const FOCUS_NAMES: Record<FocusId, string> = {
  leveling: 'Level atlama / kampanya',
  mapping: 'Map / endgame clear',
  bossing: 'Boss / pinnacle',
  economy: 'Ekonomi / currency',
  mixed: 'Karışık',
};

function renderEquipment(s: AppSnapshot): string {
  const hk = esc(s.settings.overlay.equipHotkey);
  const msg = s.equipMessage ? `<div class="note">${esc(s.equipMessage)}</div>` : '';
  const p = s.profile;
  if (!p) {
    return `<section><h3>Karakter</h3>
        <div class="muted">Karakter henüz bilinmiyor. Client.txt adı yalnızca level atlayınca ya da ölünce yazar; bir kez görülünce hatırlanır.</div>
        <div class="row"><input type="text" id="in-character" placeholder="Karakter adı" /><button id="btn-character">Kaydet</button></div>
      </section>${msg}`;
  }
  const by = p.updatedBy === 'claude' ? ' · son değişiklik: Claude' : '';
  const charLine = `<div>${esc(p.character)} <span class="muted">${p.characterSource === 'log' ? '(oyun logundan)' : '(önceki oturumdan)'}</span></div>`;

  const goals = `<section><h3>Hedeflerin</h3>
      <label for="in-goals">Hedefler (her satıra bir tane)</label>
      <textarea id="in-goals" rows="3" placeholder="ör. Arbiter of Ash’i kes&#10;T15 map’lerde ölmeden koş">${esc(p.goals.join('\n'))}</textarea>
      <label for="in-focus">Odak</label>
      <select id="in-focus"><option value="">—</option>${(Object.keys(FOCUS_NAMES) as FocusId[])
        .map((f) => `<option value="${f}" ${p.focus === f ? 'selected' : ''}>${esc(FOCUS_NAMES[f])}</option>`)
        .join('')}</select>
      <label for="in-budget">Bütçe</label>
      <input type="text" id="in-budget" value="${esc(p.budget ?? '')}" placeholder="ör. 5 divine" />
      <label for="in-playstyle">Oyun tarzı</label>
      <input type="text" id="in-playstyle" value="${esc(p.playstyle ?? '')}" placeholder="ör. hızlı clear, ölmekten nefret ediyorum" />
      <label for="in-notes">Notlar</label>
      <textarea id="in-notes" rows="2">${esc(p.notes ?? '')}</textarea>
      <div class="row"><button id="btn-profile">Kaydet</button><span class="muted">${esc(profileMessage)}</span></div>
      <div class="note">Claude Desktop her sohbette bunu okur; boşsa önce sana sorar ve cevabını buraya yazar.${esc(by)}</div>
    </section>`;

  const open = p.advice.filter((a) => a.status === 'open');
  const closed = p.advice.filter((a) => a.status !== 'open').reverse();
  const adviceLine = (a: (typeof p.advice)[number]) =>
    `<li><div>${esc(a.text)}</div><div class="muted">${a.source === 'claude' ? 'Claude' : 'sen'} · ${esc(a.at.slice(0, 10))}${a.level ? ` · seviye ${a.level}` : ''}${
      a.outcome ? ` · ${esc(a.outcome)}` : ''
    }</div><div class="row">${
      a.status === 'open'
        ? `<button data-advice="${a.id}" data-status="done">Yaptım</button><button data-advice="${a.id}" data-status="rejected">İstemiyorum</button>`
        : `<span class="badge badge-${a.status === 'done' ? 'good' : 'none'}">${a.status === 'done' ? 'Yapıldı' : 'Reddedildi'}</span><button data-advice="${a.id}" data-status="open">Geri aç</button>`
    }<button data-advice-remove="${a.id}" class="icon" title="Sil">✕</button></div></li>`;
  const advice = `<section><h3>Öneriler</h3>
      ${open.length ? `<ul class="advice">${open.map(adviceLine).join('')}</ul>` : '<div class="muted">Açık öneri yok.</div>'}
      ${closed.length ? details('advice-closed', `Kapanan ${closed.length} öneri`, `<ul class="advice">${closed.map(adviceLine).join('')}</ul>`) : ''}
      <div class="row"><input type="text" id="in-advice" placeholder="Kendi yapılacağını ekle" /><button id="btn-advice">Ekle</button></div>
    </section>`;

  const rows = s.equipment
    .map((e) => {
      const worn = e.equipped
        ? `<span class="rarity-${esc((e.equipped.rarity ?? '').toLowerCase())}">${esc(e.equipped.name)}</span>${e.equipped.base ? ` <span class="muted">${esc(e.equipped.base)}</span>` : ''}`
        : '<span class="muted">kayıtlı değil</span>';
      const target = e.target ? esc(e.target.name ?? e.target.base ?? '') : '<span class="muted">—</span>';
      const match = e.match
        ? e.match.sameUnique
          ? badge(['good', 'hedef unique'])
          : `<span class="${e.match.total && e.match.matched / e.match.total >= 0.5 ? 'up' : 'down'}">${e.match.matched}/${e.match.total} mod</span>${e.match.sameBase ? ' <span class="muted">taban aynı</span>' : ''}`
        : '';
      const move = e.equipped && e.moveTo.length
        ? `<select data-move="${esc(e.slot)}"><option value="">taşı…</option>${e.moveTo.map((m) => `<option value="${esc(m.slot)}">${esc(m.label)}</option>`).join('')}</select>`
        : '';
      const remove = e.equipped ? `<button data-unequip="${esc(e.slot)}" class="icon" title="Kaydı sil">✕</button>` : '';
      const missing = e.missing.length ? details(`eq-missing-${e.slot}`, `Eksik ${e.missing.length} hedef mod`, `<ul>${e.missing.map((x) => `<li class="muted">${esc(x)}</li>`).join('')}</ul>`) : '';
      return `<tr><td>${esc(e.label)}</td><td>${worn}<div class="muted">hedef: ${target} ${match}</div>${missing}</td><td class="num">${move}${remove}</td></tr>`;
    })
    .join('');
  const gear = `<section><h3>Giyili ekipman</h3>
      ${charLine}
      <button id="go-defence">Savunma ve yükseltme planını aç</button>
      <div class="note">Karakter panelinde (<b>C</b>) her eşyanın üstünde <b>Ctrl+C</b>, sonra <b>${hk}</b>. Eşya ilk boş uygun slota kaydedilir; yüzük ve silah setlerinde yanlışsa “taşı…”. Fiyat sorgusu yapılmaz.${
        s.equipHotkeyRegistered ? '' : ' <span class="error">Ekipman kısayolu kayıt edilemedi; Ayarlar’dan başka bir tuş seç.</span>'
      }</div>
      ${msg}
      ${rows ? `<table class="equipment">${rows}</table>` : '<div class="muted">Henüz kayıt yok ve hedef build yüklü değil.</div>'}
    </section>`;

  const reset = `<section><h3>Veri</h3>
      <div class="note">Profil yalnızca bu bilgisayarda, <code>${esc(s.reads.profile.file ?? '')}</code> dosyasında. Claude Desktop yalnızca hedefleri ve önerileri yazabilir; ekipmanı sen kaydedersin.</div>
      <div class="row"><button id="btn-reset">${confirmReset ? 'Emin misin? Tekrar bas: sil' : 'Bu karakterin profilini sil'}</button></div>
    </section>`;
  return gear + advice + goals + reset;
}

/** One-line summary for mini mode: the last item's verdicts, or the character. */
function renderMini(s: AppSnapshot): string {
  const hint = campaign(s.state.zoneName);
  const base = hint ? esc(hint) : renderMiniBase(s);
  return s.levelUp ? `${badge(['mid', `Lv ${s.levelUp.to}: yeni`])} ${base}` : base;
}

function renderMiniBase(s: AppSnapshot): string {
  const item = s.item;
  if (!item) {
    const st = s.state;
    const who = st.character ? `${esc(st.character)} · seviye ${esc(st.level ?? (s.settings.language === 'en' ? 'no level record' : 'kayıt bulunamadı'))}` : 'Karakter bekleniyor';
    return `<span class="muted">${who}${st.zoneName ? ` · ${esc(st.zoneName)}` : ''} · eşya için Ctrl+C, ${esc(s.settings.overlay.itemHotkey)}</span>`;
  }
  const parts = [`<b class="rarity-${esc((item.rarity ?? '').toLowerCase())}">${esc(item.name)}</b>`];
  if (item.fit.verdict !== 'no-slot' && item.fit.verdict !== 'no-build') parts.push(badge(VERDICT_FIT[item.fit.verdict]));
  const cmp = item.vsEquipped[0];
  if (cmp) parts.push(badge(VERDICT_CMP[cmp.verdict]));
  const p = item.price;
  if (p.status === 'loading') parts.push('<span class="muted">fiyat…</span>');
  else if (p.status === 'error') parts.push('<span class="error">fiyat yok</span>');
  else if (p.status === 'done' && p.result) {
    const r = p.result;
    if (r.kind === 'ninja') parts.push(`${fmt(r.divine)} div${chaosText(r.chaos,1)}`);
    else if (r.kind === 'trade') parts.push(r.minDivine !== undefined ? `≥ ${fmt(r.minDivine)} div${chaosText(r.minDivine,r.chaosPerDivine)}` : `${r.total} ilan`);
  }
  if (s.update.status === 'available' || s.update.status === 'ready') parts.push(badge(['mid', 'Yeni sürüm']));
  if (item.review.status === 'done' && item.review.result) parts.push(badge(VERDICT_REVIEW[item.review.result.verdict] ?? ['none', item.review.result.verdict]));
  return parts.join(' ');
}

function leaguePicker(s:AppSnapshot):string {
  const auto=s.settings.autoLeague!==false;
  const en=s.settings.language==='en';
  const ids=[...new Set([s.settings.league,...(s.market.leagues?.length?s.market.leagues:fallbackLeagues)])].filter(Boolean);
  return '<div class="row league-row"><label for="league-choice">'+(en?'League':'Lig')+'</label>'+
    '<select id="league-choice"><option value="" '+(auto?'selected':'')+'>'+(en?'Auto':'Otomatik')+' · '+esc(auto?s.settings.league:(en?'Game':'Oyun'))+'</option>'+
    ids.map(id=>'<option value="'+esc(id)+'" '+(!auto && id===s.settings.league?'selected':'')+'>'+esc(id)+'</option>').join('')+
    '</select></div>';
}

function renderItem(s: AppSnapshot): string {
  const hk = esc(s.settings.overlay.itemHotkey);
  const how = `<div class="note">Oyunda eşyanın üstüne gel, <b>Ctrl+C</b> yap (ayrıntılı modlar için Ctrl+Alt+C), sonra <b>${hk}</b>’ye bas. Uygulama panoyu yalnızca bu tuşa bastığında bir kez okur.${
    s.itemHotkeyRegistered ? '' : ' <span class="error">Eşya kısayolu kayıt edilemedi; Ayarlar’dan başka bir tuş seç.</span>'
  }</div>`;
  const msg = s.captureMessage ? `<div class="error note">${esc(s.captureMessage)}</div>` : '';
  const item = s.item;
  if (!item) return `<section><h3>Eşya</h3>${msg}${how}</section>`;
  const editor = tradeForm(item,esc);
  const tags = [
    item.itemClass,
    item.itemLevel !== undefined ? `ilvl ${item.itemLevel}` : undefined,
    item.quality ? `%${item.quality} kalite` : undefined,
  ]
    .filter(Boolean)
    .map((t) => esc(t))
    .join(' · ');
  const flags = [item.corrupted ? 'Corrupted' : '', item.unidentified ? 'Unidentified' : ''].filter(Boolean);
  const mods = item.mods.length
    ? `<ul class="mods">${item.mods
        .map(
          (m) =>
            `<li class="mod-${esc(m.source)}">${esc(m.text)}${m.flags.length ? ` <span class="muted">(${m.flags.map(esc).join(', ')})</span>` : ''}${
              m.source === 'secondary' ? ' <span class="muted">(ayrı mod satırı)</span>' : ''
            }</li>`,
        )
        .join('')}</ul>`
    : '';
  const f = item.fit;
  const fitBody = `<div>${badge(VERDICT_FIT[f.verdict])} ${esc(f.summary)}</div>
    ${
      f.matches.length
        ? `<ul>${f.matches
            .map(
              (m) =>
                `<li>${esc(m.item)}${
                  m.delta !== undefined && m.delta !== 0
                    ? ` <span class="muted">(${m.delta > 0 ? '+' : ''}${m.delta} ilk değer farkı · hedef ${esc(m.target)})</span>`
                    : ''
                }</li>`,
            )
            .join('')}</ul>`
        : ''
    }
    ${f.missing.length ? details(`missing-${item.id}`, `Hedefte olup bu eşyada olmayan ${f.missing.length} mod`, `<ul>${f.missing.map((x) => `<li class="muted">${esc(x)}</li>`).join('')}</ul>`) : ''}`;
  const history =
    s.itemHistory.length > 1
      ? `<section><h3>Son eşyalar</h3><div class="history">${s.itemHistory
          .map((h) => `<button data-item="${h.id}" class="${h.id === item.id ? 'on' : ''} rarity-${esc((h.rarity ?? '').toLowerCase())}">${esc(h.name)}</button>`)
          .join('')}</div></section>`
      : '';
  return `
    ${msg}
    <section class="item-head">
      <h2 class="rarity-${esc((item.rarity ?? '').toLowerCase())}">${esc(item.name)}</h2>
      ${item.base ? `<div>${esc(item.base)}</div>` : ''}
      <div class="muted">${tags}${flags.length ? ` · <span class="error">${flags.map(esc).join(', ')}</span>` : ''} · ${esc(item.capturedAt)}</div>
      ${mods}
    </section>
    ${loot(item,s,esc)}
    <section><h3>Build uyumu</h3>${fitBody}</section>
    ${renderVsEquipped(item, s)}
    ${s.defence?.candidates.some(c => c.id === item.id) ? '<button id="go-defence">Savunma ve bütçeyle karşılaştır</button>' : ''}
    <section><h3>Fiyat</h3>
      ${editor ? details('custom-'+item.id,'Trade filtreleri · modlar ve fiyat',editor) : ''}${renderPrice(item, s)}</section>
    ${gearPrice(item)?'<button id="reward-gear">'+(s.settings.language==='en'?'Add to rewards':'Ödüllere ekle')+'</button>':''}
    ${lab(item,s,esc)}
    ${item.craftBlocked?'':details('basics-'+item.id,s.settings.language==='en'?'Basic crafting reference':'Temel craft bilgisi',renderCraft(item))}
    <section><h3>Companion yorumu</h3>
      ${details('chat-' + item.id, 'ChatGPT için kopyala · API anahtarı gerekmez',
        `<p class="note">Özeti kontrol et, kopyala ve ChatGPT’ye yapıştır. Bu düğme yalnızca panoya yazar.</p>
        <textarea id="chat-preview" aria-label="ChatGPT özeti" readonly rows="5">${esc(chatSummary(item, s.settings.league,s.settings.language))}</textarea>
        <button id="chat-copy">ChatGPT için kopyala</button>`)}
      ${s.aiAvailable?`<div class="note">${s.settings.language==='en'?'Review shares item and scenario data. Claude also receives your profile and build.':'Yorum eşya ve senaryo verilerini paylaşır. Claude ayrıca profil ve build bilgilerini alır.'}</div><label><input type="checkbox" id="include-history"> ${s.settings.language==='en'?'Include goals, skills, budget, defence and recent decisions':'Hedef, skill, bütçe, savunma ve son kararları da ekle'}</label>`:''}
      ${renderReview(item, s)}</section>
    ${history}
    ${how}`;
}

function renderReads(s: AppSnapshot): string {
  const r = s.reads;
  return `
    <section><h3>${s.settings.language==='en'?'League':'Lig'}</h3><div>poe2_production_Config.ini · league_selected · ${s.settings.autoLeague!==false?'Auto':'Manual'} · ${esc(s.settings.league)}</div></section>
    <section><h3>Client.txt (oyun logu)</h3>
      <dl>
        <dt>Durum</dt><dd>${statusBadge(r.clientLog.status)}${r.clientLog.message ? ` <span class="muted">${esc(r.clientLog.message)}</span>` : ''}</dd>
        <dt>Dosya</dt><dd>${esc(r.clientLog.path || '—')}${r.clientLog.autoDetected ? ' <span class="muted">(otomatik bulundu)</span>' : ''}</dd>
        <dt>Konum</dt><dd>${r.clientLog.bytesOffset.toLocaleString(document.documentElement.lang==='en'?'en-US':'tr-TR')} bayt</dd>
        <dt>Satır / olay</dt><dd>${r.clientLog.linesSeen} / ${r.clientLog.eventsSeen}</dd>
        <dt>Son satır</dt><dd>${esc(r.clientLog.lastLineAt ?? '—')}</dd>
      </dl>
      <div class="note">Yalnızca dosyanın sonu okunur ve yeni satırlar izlenir. Kullanılan satırlar: bölge, seviye, ölüm, tanımlama, fısıltılar/takas, AFK, bölgeye giren/çıkan oyuncu, Build Planner yüklemesi. Sohbet ve diğer satırlar yok sayılır. Hiçbir şey bilgisayarından dışarı gönderilmez.</div>
    </section>
    <section><h3>Build Planner klasörü</h3>
      <dl>
        <dt>Durum</dt><dd>${statusBadge(r.buildPlanner.status)}</dd>
        <dt>Klasör</dt><dd>${esc(r.buildPlanner.dir || '—')}${r.buildPlanner.autoDetected ? ' <span class="muted">(otomatik)</span>' : ''}</dd>
        <dt>Dosya sayısı</dt><dd>${r.buildPlanner.fileCount}</dd>
        <dt>Aktif dosya</dt><dd>${esc(r.buildPlanner.activeBuildFile ?? '—')}</dd>
      </dl>
      <div class="note">Yalnızca <code>*.build</code> dosyaları okunur; dosyalara yazılmaz.</div>
    </section>
    <section><h3>Pano ve ekran</h3>
      <dl>
        <dt>Pano</dt><dd>yalnızca <b>${esc(r.clipboard.hotkey)}</b> ya da <b>${esc(s.settings.overlay.equipHotkey)}</b> ile</dd>
        <dt>Okuma sayısı</dt><dd>${r.clipboard.reads}</dd>
        <dt>Son okuma</dt><dd>${esc(r.clipboard.lastReadAt ?? '—')}${
          r.clipboard.lastResult ? ` <span class="muted">(${{ item: 'eşya', 'not-item': 'eşya değil', empty: 'boş' }[r.clipboard.lastResult]})</span>` : ''
        }</dd>
        <dt>Ekran</dt><dd>${s.settings.overlay.rewardEnabled?esc(s.settings.overlay.rewardKey)+' · '+(s.settings.language==='en'?'one local scan per press':'tuş başına tek yerel tarama'):'okunmaz'}</dd>
      </dl>
      <div class="note">${esc(r.clipboard.note)}</div>
    </section>
    <section><h3>Claude Desktop köprüsü</h3>
      <dl>
        <dt>Durum</dt><dd>${
          r.bridge.status === 'listening'
            ? `<span class="status-reading">● açık</span> <span class="muted">${esc(r.bridge.address ?? '')}</span>`
            : r.bridge.status === 'error'
              ? `<span class="status-error">● hata</span> <span class="muted">${esc(r.bridge.message ?? '')}</span>`
              : '<span class="status-idle">● kapalı</span>'
        }</dd>
        <dt>İstek</dt><dd>${r.bridge.requests}${r.bridge.lastRequestAt ? ` <span class="muted">(son ${esc(r.bridge.lastRequestAt)})</span>` : ''}</dd>
      </dl>
      <div class="note">Yalnızca bu bilgisayardan (127.0.0.1) ve uygulamanın ayar klasöründeki gizli anahtarla erişilebilir. Claude Desktop eklentisi buradan karakteri, hedef build’i ve yakaladığın eşyaları okur; fiyat isteğini uygulama yapar.</div>
    </section>
    <section><h3>Oyuncu profili</h3>
      <dl>
        <dt>Karakter</dt><dd>${esc(r.profile.character ?? '—')}</dd>
        <dt>Dosya</dt><dd>${esc(r.profile.file ?? r.profile.dir)}</dd>
        <dt>Son yazma</dt><dd>${r.profile.lastWriteAt ? `${esc(r.profile.lastWriteAt)} <span class="muted">(${r.profile.lastWriteBy === 'claude' ? 'Claude Desktop' : 'sen'})</span>` : '—'}</dd>
      </dl>
      <div class="note">Hedeflerin, kaydettiğin giyili eşyalar ve öneriler. Yalnızca bu bilgisayarda durur; Ekipman sekmesinde görüp düzenleyebilir ya da silebilirsin.</div>
    </section>
    <section><h3>Ağ</h3>
      <dl>
        <dt>Sunucular</dt><dd>${r.network.hosts.map(esc).join(', ')}</dd>
        <dt>User-Agent</dt><dd>${esc(r.network.userAgent)}</dd>
      </dl>
      <div class="note">İstekler yalnızca senin eylemlerinle yapılır: Market’te “Yenile”, eşya kısayolu (otomatik fiyat açıksa tek sorgu), “Fiyata bak”, Claude Desktop’tan fiyat_sorgula ve “Companion yorumu al”. Rate-limit başlıklarına uyulur, sonuçlar önbelleğe alınır; trade sitesi reddederse birkaç dakika tekrar sorulmaz.</div>
      ${
        r.network.recent.length
          ? `<ul>${r.network.recent.map((q) => `<li><span class="muted">${esc(q.at)}</span> ${esc(q.status)} ${esc(q.url)}</li>`).join('')}</ul>`
          : ''
      }
    </section>
    <section><h3>Okunmayanlar</h3>
      <div class="note">Oyun belleği, oyun süreci ve ağ trafiği okunmaz; oyuna tuş gönderilmez, makro yoktur. Bir kısayol = bir aksiyon.</div>
    </section>`;
}

function renderMarket(s: AppSnapshot): string {
  const m = s.market;
  const rows = m.currencies
    .map(
      (c) =>
        `<tr><td>${esc(c.name)}</td><td class="num">${fmt(c.value)} ${esc(c.primary)}</td><td class="num">${
          c.exalted !== undefined ? `${fmt(c.exalted)} ex` : ''
        }</td></tr>`,
    )
    .join('');
  return `
    <section><h3>Lig: ${esc(m.league)}</h3>
      <div class="row"><button id="btn-market">Yenile</button><span class="muted">${m.updatedAt ? `güncellendi ${esc(m.updatedAt)}` : 'henüz istek yapılmadı'}</span></div>
      ${m.error ? `<div class="error note">${esc(m.error)}</div>` : ''}
      ${rows ? `<table>${rows}</table>` : ''}
      <div class="note">Kaynak: poe.ninja (currency exchange) ve trade2 lig listesi.</div>
    </section>
    ${m.leagues.length ? `<section><h3>trade2 ligleri</h3><div>${m.leagues.map(esc).join(' · ')}</div></section>` : ''}`;
}

function fmt(n: number): string {
  if (n >= 100) return n.toFixed(0);
  if (n >= 1) return n.toFixed(2);
  return n.toPrecision(3);
}

/** "Sonra" hides the banner until a newer version comes out. */
let dismissedUpdate = localStorage.getItem('update.dismissed') ?? '';

/** Release notes are markdown; show them as plain text without the markup. */
function plainNotes(md: string): string {
  const cut = md.search(/^#{1,6}\s*İndir\b/m); // the download block every release ends with
  return (cut >= 0 ? md.slice(0, cut) : md)
    .split('\n')
    .map((l) => l.replace(/^#{1,6}\s*/, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/^- /, '• '))
    .join('\n')
    .trim();
}

/** Banner above every tab while a new version is available, downloading or ready. */
function renderLevelUp(s: AppSnapshot): string {
  const lv = s.levelUp;
  if (!lv) return '';
  const lines: string[] = [];
  for (const k of lv.newSkills) lines.push(`<li>Yeni skill: <b>${esc(k.name)}</b>${k.supports.length ? ` <span class="muted">· ${esc(k.supports.join(', '))}</span>` : ''}</li>`);
  for (const x of lv.newSupports) lines.push(`<li>${esc(x.skill)} için yeni support: <b>${esc(x.support)}</b></li>`);
  for (const k of lv.endedSkills) lines.push(`<li class="muted">Planda artık yok: ${esc(k)}</li>`);
  for (const x of lv.endedSupports) lines.push(`<li class="muted">${esc(x.skill)}: ${esc(x.support)} planda artık yok</li>`);
  if (lv.passivesAdded || lv.passivesRemoved) {
    lines.push(`<li>Pasif ağacı: ${lv.passivesAdded ? `+${lv.passivesAdded} puan` : ''}${lv.passivesAdded && lv.passivesRemoved ? ', ' : ''}${lv.passivesRemoved ? `${lv.passivesRemoved} puan planda değişiyor` : ''} <span class="muted">(Build Planner’da bak)</span></li>`);
  }
  for (const x of lv.slots) {
    const worn = x.worn ? ` <span class="muted">· giydiğin: ${esc(x.worn)}${x.match ? ` (${esc(x.match)})` : ''}</span>` : '';
    lines.push(`<li>${esc(x.label)}: hedef <b>${esc(x.target)}</b>${worn}</li>`);
  }
  const advice = lv.advice.length ? `<div class="note"><b>Açık önerilerin:</b></div><ul>${lv.advice.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  const plan = lines.length ? `<ul>${lines.join('')}</ul>` : '';
  const title = lv.adviceOnly ? 'Planda bu seviyede değişiklik yok' : 'Planında değişenler';
  return `<section class="levelup"><div><b>Seviye ${esc(lv.from)} → ${esc(lv.to)}</b> <span class="muted">· ${esc(title)}</span></div>${plan}${advice}
    <div class="row"><button data-levelup-dismiss class="primary">Tamam</button></div></section>`;
}

function renderUpdateBanner(u: UpdateView): string {
  const v = esc(u.latest ?? '');
  if (u.status === 'available') {
    if (u.latest === dismissedUpdate) return '';
    const action = u.selfUpdate
      ? '<button data-update="update" class="primary">Güncelle</button>'
      : `<button data-open="${esc(u.downloadUrl ?? u.url ?? '')}" class="primary">İndir</button>`;
    const notes = u.notes ? `<details><summary>Neler değişti?</summary><div class="notes">${esc(plainNotes(u.notes))}</div></details>` : '';
    return `<section class="update"><div><b>Yeni sürüm ${v}</b> <span class="muted">(sende ${esc(u.current)})</span></div>
      <div class="row">${action}<button data-update-later="${v}">Sonra</button></div>
      <div class="note">${u.selfUpdate ? 'İndirir ve Companion’ı yeniden başlatır; oyun etkilenmez. Ayarların ve profilin korunur.' : 'Yeni exe’yi indirip eskisinin yerine koy; ayarların ve profilin korunur.'}</div>${notes}</section>`;
  }
  if (u.status === 'downloading') {
    const pct = u.percent ?? 0;
    return `<section class="update"><div>Sürüm ${v} indiriliyor… %${pct}</div><div class="bar"><i style="width:${pct}%"></i></div>
      <div class="note">Bitince Companion yeniden başlar.</div></section>`;
  }
  if (u.status === 'ready') {
    return `<section class="update"><div><b>Sürüm ${v} hazır.</b></div>
      <div class="row"><button data-update="install" class="primary">Yeniden başlat</button><span class="muted">${u.mode === 'installer' ? 'ya da uygulamadan çıkınca kurulur' : ''}</span></div></section>`;
  }
  // Download or swap failed (a failed check clears downloadUrl).
  if (u.status === 'error' && u.downloadUrl && u.selfUpdate !== undefined) {
    return `<section class="update"><div class="error">${esc(u.error ?? '')}</div>
      <div class="row"><button data-update="update">Tekrar dene</button><button data-open="${esc(u.downloadUrl)}">Elle indir</button></div></section>`;
  }
  return '';
}

const UPDATE_STATUS: Record<UpdateView['status'], string> = {
  idle: 'henüz bakılmadı',
  checking: 'bakılıyor…',
  none: 'güncel',
  available: 'yeni sürüm var',
  downloading: 'indiriliyor',
  ready: 'kurulmaya hazır',
  error: 'hata',
  off: 'kapalı',
};

function sizeOptions(values: number[], current: number): string {
  const all = values.includes(current) ? values : [...values, current].sort((a, b) => a - b);
  return all.map((v) => `<option value="${v}" ${v === current ? 'selected' : ''}>${v} px</option>`).join('');
}

function renderSettings(s: AppSnapshot): string {
  const st = s.settings;
  return `
    <section><h3>PoE2 Companion · Early Access</h3>
      <div class="note">Hangi eşyada veya bölgede ne bekledin, ne gördün? GitHub bildirimleri herkese açıktır. Kişisel bilgileri çıkar.</div>
      <div class="row"><button data-open="https://github.com/yemrealtanay/poe2companinon/issues/new/choose">Geri bildirim ver ↗</button></div></section>
    <section><label for="language">Language / Dil</label>
      <select id="language"><option value="tr" ${st.language!=='en'?'selected':''}>Türkçe</option><option value="en" ${st.language==='en'?'selected':''}>English (Beta)</option></select></section>
    <section><h3>Dosya yolları</h3>
      <label for="in-log">Client.txt yolu (boş = otomatik bul)</label>
      <input type="text" id="in-log" value="${esc(st.clientLogPath)}" placeholder="${esc(s.reads.clientLog.path)}" />
      <label for="in-bp">Build Planner klasörü (boş = otomatik bul)</label>
      <input type="text" id="in-bp" value="${esc(st.buildPlannerDir)}" placeholder="${esc(s.reads.buildPlanner.dir)}" />
      <div class="row"><button id="btn-detect">Otomatik bul</button><span id="detect-out" class="muted"></span></div>
    </section>
    <section><h3>Lig ve overlay</h3>
      ${leaguePicker(s)}
      <div class="note">${st.language==='en'?'Auto reads league_selected from the game configuration. Manual choices override it.':'Otomatik seçim oyunun ayar dosyasındaki league_selected değerini izler. Elle seçtiğin lig önceliklidir.'}</div>
      <label for="in-hotkey">Göster/gizle kısayolu ${s.hotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi — başka bir uygulama kullanıyor olabilir)</span>'}</label>
      <input type="text" id="in-hotkey" value="${esc(st.overlay.hotkey)}" />
      <label for="in-rewardkey">${st.language==='en'?'Reward scan shortcut':'Ödül tarama kısayolu'}</label>
      <input type="text" id="in-rewardkey" value="${esc(st.overlay.rewardKey??'F9')}">
      <label><input type="checkbox" id="in-rewardenabled" ${st.overlay.rewardEnabled?'checked':''}> ${st.language==='en'?'One local game-window scan per press. No image upload.':'Tuşa basınca tek seferlik yerel oyun penceresi taraması. Görüntü yüklenmez.'}</label>
      <label for="in-itemhotkey">Eşya kısayolu (oyunda Ctrl+C’den sonra) ${s.itemHotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi)</span>'}</label>
      <input type="text" id="in-itemhotkey" value="${esc(st.overlay.itemHotkey)}" />
      <label for="in-equiphotkey">Ekipman kısayolu (karakter panelinde Ctrl+C’den sonra) ${s.equipHotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi)</span>'}</label>
      <input type="text" id="in-equiphotkey" value="${esc(st.overlay.equipHotkey)}" />
      <label for="in-cthotkey">Tıklama geçirgenliği aç/kapat (⇄) ${s.clickThroughHotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi)</span>'}</label>
      <input type="text" id="in-cthotkey" value="${esc(st.overlay.clickThroughHotkey)}" />
      <label class="check"><input type="checkbox" id="in-autoprice" ${st.autoPrice ? 'checked' : ''} /> Eşya yakalanınca fiyatına otomatik bak (tek sorgu)</label>
      <label class="check"><input type="checkbox" id="in-levelreminders" ${st.levelReminders ? 'checked' : ''} /> Seviye atlayınca planımdaki değişiklikleri hatırlat (Client.txt + Build Planner, yapay zekasız)</label>
      <label for="in-opacity">Opaklık (${Math.round(st.overlay.opacity * 100)}%)</label>
      <input type="range" id="in-opacity" min="0.3" max="1" step="0.05" value="${st.overlay.opacity}" />
      <label for="in-contact">User-Agent iletişim bilgisi (isteğe bağlı, boş bırakılabilir)</label>
      <input type="text" id="in-contact" value="${esc(st.networkContact)}" placeholder="ör. e-posta — GGG istekte iletişim bilgisi ister" />
      <div class="row"><button id="btn-save">Kaydet</button><span class="muted">${esc(settingsMessage)}</span></div>
    </section>
    <section><h3>Sürüm ve güncelleme</h3>
      <dl>
        <dt>Sürüm</dt><dd>${esc(s.version)} <span class="muted">(${{ installer: 'kurulum', portable: 'portable', dev: 'geliştirme' }[s.update.mode]})</span></dd>
        <dt>Durum</dt><dd>${esc(UPDATE_STATUS[s.update.status])}${s.update.latest && s.update.status === 'none' ? ` <span class="muted">(son: ${esc(s.update.latest)})</span>` : ''}${
          s.update.checkedAt ? ` <span class="muted">· ${esc(s.update.checkedAt)}</span>` : ''
        }${s.update.error ? ` <span class="error">${esc(s.update.error)}</span>` : ''}</dd>
      </dl>
      <label class="check"><input type="checkbox" id="in-updatecheck" ${st.updateCheck ? 'checked' : ''} /> Yeni sürümü otomatik kontrol et (açılışta ve 6 saatte bir, GitHub’a tek istek)</label>
      <div class="row"><button id="btn-update-check" ${s.update.mode === 'dev' ? 'disabled' : ''}>Şimdi kontrol et</button><button data-open="https://yemrealtanay.github.io/poe2companinon/">İndirme sayfası</button></div>
    </section>
    <section><h3>Overlay boyutu</h3>
      <div class="grid3">
        <div><label for="in-width">Genişlik</label><select id="in-width">${sizeOptions([340, 380, 420, 480, 560], st.overlay.width)}</select></div>
        <div><label for="in-height">Yükseklik</label><select id="in-height">${sizeOptions([420, 560, 720, 900, 1100], st.overlay.height)}</select></div>
        <div><label for="in-zoom">Yazı</label><select id="in-zoom">${[0.8, 0.9, 1, 1.1, 1.2]
          .map((z) => `<option value="${z}" ${Math.abs(st.overlay.zoom - z) < 0.01 ? 'selected' : ''}>%${Math.round(z * 100)}</option>`)
          .join('')}</select></div>
      </div>
      <div class="row"><button id="btn-collapse-set">${st.overlay.collapsed ? 'Büyüt' : 'Mini moda geç'}</button><button id="btn-resetpos">Konumu sıfırla</button></div>
      <div class="note">Seçince hemen uygulanır. Overlay’i başlık çubuğundan sürükleyerek taşıyabilirsin; yeri hatırlanır. ▾ düğmesi (ya da tepsi menüsü) mini moda geçirir: yalnızca son eşyanın özeti kalır.</div>
    </section>
    <section><h3>Claude Desktop (API anahtarı gerekmez)</h3>
      <label class="check"><input type="checkbox" id="in-bridge" ${st.mcpBridge ? 'checked' : ''} /> Claude Desktop köprüsünü aç (yalnızca bu bilgisayar)</label>
      <div class="row"><button id="btn-extension" ${s.claudeExtension.available ? '' : 'disabled'}>Eklenti dosyasını hazırla</button><span class="muted">${esc(
        extensionMessage || (s.claudeExtension.available ? '' : 'Eklenti dosyası bu kurulumda yok.'),
      )}</span></div>
      ${
        extensionPath
          ? `<ol class="steps">
          <li>Claude Desktop’u aç <span class="muted">(yoksa <a href="#" data-open="https://claude.ai/download">claude.ai/download</a>)</span>.</li>
          <li>Settings → Extensions (yeni sürümlerde Settings → Desktop app → Extensions yanında <b>Manage</b>).</li>
          <li><b>Advanced settings</b> → Extension Developer → <b>Install Extension…</b></li>
          <li>Açılan klasördeki <code>${esc(extensionPath)}</code> dosyasını seç, “Install” de.</li>
        </ol>`
          : ''
      }
      <div class="note">Dosyaya çift tıklamak Windows’ta çalışmaz; kurulum Claude Desktop’un içinden yapılır. Sonra sohbette “son eşyamı yorumla”, “build danışmanım ol” diyebilirsin; yorumu kendi Claude aboneliğin yapar. Uygulama ve köprü açık olmalı.</div>
    </section>
    <section><h3>Uygulama içi yorum (isteğe bağlı)</h3>
      <label for="in-model">Model</label>
      <select id="in-model">${(Object.keys(MODEL_NAMES) as (keyof typeof MODEL_NAMES)[])
        .map((m) => `<option value="${m}" ${st.ai.model === m ? 'selected' : ''}>${esc(MODEL_NAMES[m])} — yorum başı ${REVIEW_COST[m]}</option>`)
        .join('')}</select>
      <label for="in-effort">Düşünme düzeyi</label>
      <select id="in-effort">${(['low', 'medium', 'high'] as const)
        .map((e) => `<option value="${e}" ${st.ai.effort === e ? 'selected' : ''}>${{ low: 'düşük (hızlı, ucuz)', medium: 'orta', high: 'yüksek (yavaş, pahalı)' }[e]}</option>`)
        .join('')}</select>
      <div class="row"><button id="btn-save-ai">Kaydet</button></div>
      <dl>
        <dt>Bu ay</dt><dd>${st.aiUsage.month ? `$${st.aiUsage.usd.toFixed(3)} · ${st.aiUsage.calls} yorum <span class="muted">(${esc(st.aiUsage.month)}, tahmini)</span>` : 'henüz kullanım yok'}</dd>
      </dl>
      <div class="note">Yalnızca bir eşyada “Companion yorumu al”a bastığında seçili sağlayıcıya eşya metni, sınıf, seviye, hedef uyumu, ekipman kıyası ve fiyat sonucu gönderilir. Claude ayrıca profil ve build bağlamı alır. ChatGPT aboneliği API ücretini kapsamaz. Önce modeli kaydet, sonra ilgili anahtarı gir.</div>
    </section>
    <section><h3>${st.ai.model === 'gpt-5-mini' ? 'OpenAI' : 'Claude'} API anahtarı</h3>
      <div>${st.hasApiKey ? '<span class="status-reading">● kayıtlı (şifreli)</span>' : '<span class="status-idle">● yok</span>'}</div>
      ${st.secretStorageAvailable ? '' : '<div class="error note">Windows güvenli depolama kullanılamıyor; anahtar kaydedilemez.</div>'}
      <div class="row"><input type="password" id="in-key" placeholder="${st.ai.model === 'gpt-5-mini' ? 'sk-…' : 'sk-ant-…'}" autocomplete="off" /><button id="btn-key">Kaydet</button>${
        st.hasApiKey ? '<button id="btn-key-clear">Sil</button>' : ''
      }</div>
      <div class="note">Anahtar Electron safeStorage (Windows DPAPI) ile şifrelenip yalnızca bu bilgisayarda saklanır; arayüze geri gönderilmez.</div>
    </section>`;
}

let renderQueued = false;
/** Coalesce bursts of snapshots into one paint. */
function scheduleRender(): void {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => {
    renderQueued = false;
    render();
  });
}

let lastMini = '';
let lastContent = '';

function render(): void {
  if (!snap) return;
  const short = (k: string) => k.replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl');
  document.getElementById('hotkey-hint')!.textContent = `${short(snap.settings.overlay.hotkey)} · eşya ${short(snap.settings.overlay.itemHotkey)} · giyili ${short(snap.settings.overlay.equipHotkey)}`;
  const ct = snap.settings.overlay.clickThrough;
  const ctBtn = document.getElementById('btn-clickthrough')!;
  ctBtn.classList.toggle('on', ct);
  ctBtn.title = ct
    ? `Tıklama geçirgen AÇIK: fare oyuna geçer (bu şerit hariç). Kapatmak için tıkla ya da ${short(snap.settings.overlay.clickThroughHotkey)}`
    : `Tıklama geçirgenliği: fare overlay’in içinden oyuna geçsin (${short(snap.settings.overlay.clickThroughHotkey)})`;
  document.body.classList.toggle('clickthrough', ct);
  if (ct && overTitlebar) void api.setMouseIgnore(false);
  setLanguage(snap.settings.language ?? 'tr');
  document.getElementById('ea-feedback')!.textContent=snap.settings.language==='en'?'Early Access · Feedback ↗':'Early Access · Geri bildirim ↗';
  const collapsed = snap.settings.overlay.collapsed;
  document.body.classList.toggle('collapsed', collapsed);
  const cb = document.getElementById('btn-collapse')!;
  cb.textContent = collapsed ? '▴' : '▾';
  cb.title = collapsed ? 'Büyüt' : 'Küçült (mini mod)';
  const mini = renderMini(snap);
  if (mini !== lastMini) {
    lastMini = mini;
    document.getElementById('mini')!.innerHTML = mini;
  }
  if (collapsed) return;
  const scroll = content.scrollTop;
  const html =
    tab === 'status'
      ? dashboard(snap,esc)+renderStatus(snap)
      : tab === 'temple' ? temple(snap.settings.language==='en',snap.settings.league)
      : tab === 'rewards' ? rewards(snap)
      : tab === 'campaign' ? renderCampaign(snap)
      : tab === 'item'
        ? renderItem(snap)
        : tab === 'equipment'
          ? intake(snap)+renderEquipment(snap)
          : tab === 'defence'
          ? renderDefence(snap, esc)
          : tab === 'reads'
          ? renderReads(snap)
          : tab === 'market'
            ? renderMarket(snap)
            : renderSettings(snap);
  const hint = campaign(snap.state.zoneName);
  const quest = hint && tab !== 'campaign'
    ? '<section class="quest"><h3>Campaign · '+esc(snap.state.zoneName)+'</h3>'+esc(hint)+'<div class="note">Ödülün alınıp alınmadığı izlenmiyor.</div></section>' : '';
  const picker = ['item','defence','market','rewards'].includes(tab) ? leaguePicker(snap) : '';
  const death=snap.state.lastDeath;
  const alert=death && death.character===snap.profile?.character && tab!=='status' && death.at!==sessionStorage.getItem('seen-death')
    ? '<button id="death-open">Death Detective · '+esc(death.zone)+'</button>':'';
  if(tab==='status' && death)sessionStorage.setItem('seen-death',death.at);
  const full = renderUpdateBanner(snap.update) + renderLevelUp(snap) + alert + picker + quest + html;
  if (full === lastContent) return;
  lastContent = full;
  content.innerHTML = full;
  content.scrollTop = scroll;
  wire();
}

function setTab(t: Tab): void {
  tab = t;
  settingsMessage = '';
  extensionMessage = '';
  extensionPath = '';
  equipResult = '';
  profileMessage = '';
  confirmReset = false;
  document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((x) => x.classList.toggle('active', x.dataset['tab'] === t));
  content.scrollTop = 0;
  render();
}

function val(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
}

function checked(id: string): boolean {
  return (document.getElementById(id) as HTMLInputElement | null)?.checked ?? false;
}

function wire(): void {
  if(snap && tab==='temple')wireTemple(render);
  if(snap && tab==='rewards')wireRewards(snap,esc,render);
  document.getElementById('reward-gear')?.addEventListener('click',()=>{
    if(snap?.item){addGear(snap.item,snap);setTab('rewards');}
  });
  if(snap)wireCoach(snap,setTab);
  document.getElementById('death-open')?.addEventListener('click',()=>setTab('status'));
  const leagueChoice = document.querySelector<HTMLSelectElement>('#league-choice');
  if (leagueChoice && tab!=='settings') leagueChoice.onchange=async()=>{
    const league=leagueChoice.value;
    leagueChoice.disabled=true;
    try {
      snap=await api.updateSettings(league?{league,autoLeague:false}:{autoLeague:true});
      render();
      if (tab==='item' && snap.item && snap.item.price.status==='idle' && snap.settings.autoPrice)
        await api.priceItem(snap.item.id);
    } finally { leagueChoice.disabled=false; }
  };
  document.getElementById('language')?.addEventListener('change',async () => {
    snap = await api.updateSettings({language:val('language')==='en'?'en':'tr'});
    lastContent='';
    render();
  });
  const selected = snap?.item;
  if (selected && tab==='item') wireTrade(selected,edit=>void api.priceItem(selected.id,edit));
  if (snap && tab === 'defence') wireDefence(snap, esc, () => setTab('equipment'));
  document.getElementById('go-defence')?.addEventListener('click', () => setTab('defence'));
  wireCopy();
  if (snap) wireScenario(snap);
  document.getElementById('btn-market')?.addEventListener('click', () => void api.refreshMarket());
  content.querySelectorAll<HTMLButtonElement>('[data-price]').forEach((b) =>
    b.addEventListener('click', () => void api.priceItem(Number(b.dataset['price']))),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-review]').forEach((b) =>
    b.addEventListener('click', () => {
      b.disabled = true;
      void api.reviewItem(Number(b.dataset['review']),snap?aiContext(snap):undefined);
    }),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-item]').forEach((b) =>
    b.addEventListener('click', () => void api.selectItem(Number(b.dataset['item']))),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-open]').forEach((b) =>
    b.addEventListener('click', () => void api.openExternal(b.dataset['open']!)),
  );
  content.querySelectorAll<HTMLDetailsElement>('details[data-key]').forEach((d) =>
    d.addEventListener('toggle', () => {
      const k = d.dataset['key']!;
      if (d.open) openDetails.add(k);
      else openDetails.delete(k);
    }),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-equip]').forEach((b) =>
    b.addEventListener('click', async () => {
      const slot = val('sel-equip');
      equipResult = (await api.equipItem(Number(b.dataset['equip']), slot)).message;
      render();
    }),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-unequip]').forEach((b) =>
    b.addEventListener('click', () => void api.unequip(b.dataset['unequip']!)),
  );
  content.querySelectorAll<HTMLSelectElement>('[data-move]').forEach((sel) =>
    sel.addEventListener('change', () => {
      if (sel.value) void api.moveEquipped(sel.dataset['move']!, sel.value);
    }),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-advice]').forEach((b) =>
    b.addEventListener('click', () => void api.setAdviceStatus(Number(b.dataset['advice']), b.dataset['status'] as 'open' | 'done' | 'rejected')),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-advice-remove]').forEach((b) =>
    b.addEventListener('click', () => void api.removeAdvice(Number(b.dataset['adviceRemove']))),
  );
  document.getElementById('btn-advice')?.addEventListener('click', async () => {
    const t = val('in-advice').trim();
    if (t) await api.addAdvice(t);
  });
  document.getElementById('btn-character')?.addEventListener('click', () => void api.setCharacter(val('in-character')));
  document.getElementById('btn-profile')?.addEventListener('click', async () => {
    const focus = val('in-focus') as FocusId | '';
    await api.updateProfile({
      goals: val('in-goals').split('\n').map((g) => g.trim()).filter(Boolean),
      focus: focus || null,
      budget: val('in-budget') || null,
      playstyle: val('in-playstyle') || null,
      notes: val('in-notes') || null,
    });
    profileMessage = 'kaydedildi';
    snap = await api.getSnapshot();
    render();
  });
  document.getElementById('btn-reset')?.addEventListener('click', async () => {
    if (!confirmReset) {
      confirmReset = true;
      render();
      return;
    }
    confirmReset = false;
    if (snap?.profile) forgetDefence(snap.profile.character);
    await api.resetProfile();
  });
  for (const [id, key] of [['in-width', 'width'], ['in-height', 'height'], ['in-zoom', 'zoom']] as const) {
    document.getElementById(id)?.addEventListener('change', async () => {
      snap = await api.updateSettings({ overlay: { [key]: Number(val(id)) } });
      render();
    });
  }
  content.querySelector('[data-levelup-dismiss]')?.addEventListener('click', () => void api.dismissLevelUp());
  content.querySelectorAll<HTMLButtonElement>('[data-update]').forEach((b) =>
    b.addEventListener('click', () => {
      b.disabled = true;
      void (b.dataset['update'] === 'install' ? api.installUpdate() : api.downloadUpdate());
    }),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-update-later]').forEach((b) =>
    b.addEventListener('click', () => {
      dismissedUpdate = b.dataset['updateLater'] ?? '';
      localStorage.setItem('update.dismissed', dismissedUpdate);
      render();
    }),
  );
  document.getElementById('btn-update-check')?.addEventListener('click', () => void api.checkUpdate());
  document.getElementById('in-updatecheck')?.addEventListener('change', async () => {
    snap = await api.updateSettings({ updateCheck: checked('in-updatecheck') });
    render();
  });
  document.getElementById('btn-collapse-set')?.addEventListener('click', () => void api.setCollapsed(!snap?.settings.overlay.collapsed));
  document.getElementById('btn-resetpos')?.addEventListener('click', () => void api.resetOverlayPosition());
  document.getElementById('btn-extension')?.addEventListener('click', async () => {
    extensionMessage = 'açılıyor…';
    render();
    const r = await api.installClaudeExtension();
    extensionMessage = r.ok ? 'Klasör açıldı; aşağıdaki adımları izle.' : r.message;
    extensionPath = r.path ?? '';
    render();
  });
  document.getElementById('btn-save-ai')?.addEventListener('click', async () => {
    const model = val('in-model') as AppSnapshot['settings']['ai']['model'];
    const effort = val('in-effort') as AppSnapshot['settings']['ai']['effort'];
    snap = await api.updateSettings({ ai: { model, effort } });
    settingsMessage = 'kaydedildi';
    render();
  });
  document.getElementById('btn-detect')?.addEventListener('click', async () => {
    const out = document.getElementById('detect-out')!;
    out.textContent = 'aranıyor…';
    const d = await api.detectPaths();
    if (d.clientLog.found) (document.getElementById('in-log') as HTMLInputElement).value = d.clientLog.found;
    if (d.buildPlanner.found) (document.getElementById('in-bp') as HTMLInputElement).value = d.buildPlanner.found;
    out.textContent = `Client.txt: ${d.clientLog.found ? 'bulundu' : `bulunamadı (${d.clientLog.candidates.length} yer denendi)`} · Build Planner: ${
      d.buildPlanner.found ? 'bulundu' : 'bulunamadı'
    }`;
  });
  document.getElementById('btn-save')?.addEventListener('click', async () => {
    snap = await api.updateSettings({
      clientLogPath: val('in-log'),
      buildPlannerDir: val('in-bp'),
      ...(val('league-choice') ? {league:val('league-choice'),autoLeague:false}:{autoLeague:true}),
      networkContact: val('in-contact'),
      autoPrice: checked('in-autoprice'),
      levelReminders: checked('in-levelreminders'),
      mcpBridge: checked('in-bridge'),
      overlay: {
        hotkey: val('in-hotkey'),
        rewardEnabled:checked('in-rewardenabled'),
        rewardKey:val('in-rewardkey'),
        itemHotkey: val('in-itemhotkey'),
        equipHotkey: val('in-equiphotkey'),
        clickThroughHotkey: val('in-cthotkey'),
        opacity: Number(val('in-opacity')),
      },
    });
    settingsMessage = 'kaydedildi';
    render();
  });
  document.getElementById('btn-key')?.addEventListener('click', async () => {
    if (val('in-model') !== snap?.settings.ai.model) {
      settingsMessage = 'Önce model seçimini kaydet.';
      render();
      return;
    }
    const r = await api.setApiKey(val('in-key'));
    settingsMessage = r.ok ? 'anahtar kaydedildi' : `hata: ${r.error ?? ''}`;
    snap = await api.getSnapshot();
    render();
  });
  document.getElementById('btn-key-clear')?.addEventListener('click', async () => {
    await api.clearApiKey();
    snap = await api.getSnapshot();
    render();
  });
}

document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset['tab'] as Tab)));
api.onRewards?.(scan=>{
  receive(scan);
  setTab('rewards');
});
api.onShowItem((t) => setTab(t));
document.getElementById('ea-feedback')!.addEventListener('click',()=>void api.openExternal('https://github.com/yemrealtanay/poe2companinon/issues/new/choose'));
document.getElementById('btn-hide')!.addEventListener('click', () => void api.hideOverlay());
document.getElementById('btn-collapse')!.addEventListener('click', () => {
  if (snap) void api.setCollapsed(!snap.settings.overlay.collapsed);
});
document.getElementById('mini')!.addEventListener('click', () => {
  if (snap?.settings.overlay.collapsed) {
    void api.setCollapsed(false);
    if (snap.item) setTab('item');
  }
});
document.getElementById('btn-clickthrough')!.addEventListener('click', () => {
  if (snap) void api.setClickThrough(!snap.settings.overlay.clickThrough);
});

// Click-through passes the mouse to the game, which would make the ⇄ button
// itself unclickable. The window still receives mouse moves (forward: true),
// so the title bar takes clicks while the pointer is over it.
const titlebar = document.getElementById('titlebar')!;
titlebar.addEventListener('mouseenter', () => {
  overTitlebar = true;
  if (snap?.settings.overlay.clickThrough) void api.setMouseIgnore(false);
});
titlebar.addEventListener('mouseleave', () => {
  overTitlebar = false;
  if (snap?.settings.overlay.clickThrough) void api.setMouseIgnore(true);
});

api.onSnapshot((s) => {
  recordDeath(s);
  snap = s;
  // Do not wipe a form the user is typing into.
  const typing = document.activeElement instanceof HTMLInputElement || document.activeElement instanceof HTMLTextAreaElement;
  if (typing && document.activeElement?.closest('#craft-lab') && document.getElementById('craft-lab')?.dataset.item===String(s.item?.id) && document.getElementById('craft-lab')?.dataset.owner===(s.profile?.character??''))return;
  if (((document.activeElement?.closest('#trade-edit')?.getAttribute('data-item-id') === String(s.item?.id) && !content.querySelector('#trade-edit button:disabled')) || tab === 'settings' || tab === 'equipment' || (tab === 'defence' && document.getElementById('defence')?.dataset['char'] === s.profile?.character)) && typing && content.contains(document.activeElement)) return;
  scheduleRender();
});
void api.getSnapshot().then((s) => {
  snap = s;
  scheduleRender();
});
