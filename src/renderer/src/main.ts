import type { AppSnapshot, ItemPriceView, ItemView, SourceStatus } from '../../shared/ipc';

type Tab = 'status' | 'item' | 'reads' | 'market' | 'settings';

const api = window.companion;
const content = document.getElementById('content')!;
let snap: AppSnapshot | null = null;
let tab: Tab = 'status';
let settingsMessage = '';
let extensionMessage = '';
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
    ? `${esc(st.character)} <span class="muted">${esc(st.characterClass ?? '')}</span> — seviye ${esc(st.level ?? '?')}`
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
        ? `Uygulama içi yorum açık (${esc(MODEL_NAMES[s.settings.ai.model])}). Yalnızca “Companion yorumu al”a bastığında çağrılır.`
        : 'Uygulama içi yorum için API anahtarı yok. Claude Desktop kullanıyorsan Ayarlar → “Claude Desktop’a bağla”.'
    }</div></section>`;
}

const MODEL_NAMES: Record<AppSnapshot['settings']['ai']['model'], string> = {
  'claude-opus-5-5': 'Claude Opus 5.5',
  'claude-sonnet-5-5': 'Claude Sonnet 5.5',
  'claude-haiku-5-5': 'Claude Haiku 5.5',
};
/** Rough cost of one review (~3k input, ~1.5k output tokens incl. thinking). */
const REVIEW_COST: Record<AppSnapshot['settings']['ai']['model'], string> = {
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

function divText(d: number | undefined, exPerDiv: number | undefined): string {
  if (d === undefined) return '—';
  if (d >= 1 || !exPerDiv) return `${fmt(d)} div`;
  return `${fmt(d * exPerDiv)} ex <span class="muted">(${fmt(d)} div)</span>`;
}

function renderPrice(item: ItemView, s: AppSnapshot): string {
  const p = item.price;
  const exPerDiv =
    (p.result?.kind === 'trade' ? p.result.exaltedPerDivine : undefined) ?? s.market.currencies.find((c) => c.id === 'divine')?.exalted;
  const button = `<button data-price="${item.id}">${p.status === 'idle' ? 'Fiyata bak' : 'Tekrar bak'}</button>`;
  if (p.status === 'idle') return `<div class="row">${button}<span class="muted">Otomatik fiyat kapalı.</span></div>`;
  if (p.status === 'loading') return '<div class="muted">Fiyata bakılıyor…</div>';
  if (p.status === 'error') return `<div class="error note">${esc(p.error)}</div><div class="row">${button}</div>`;
  const r = p.result as ItemPriceView;
  if (r.kind === 'unpriced') return `<div class="muted">${esc(r.reason)}</div>`;
  if (r.kind === 'ninja') {
    const ex = r.exalted !== undefined ? `${fmt(r.exalted)} ex` : '';
    return `<dl>
      <dt>Birim</dt><dd>${fmt(r.divine)} div ${ex ? `<span class="muted">· ${ex}</span>` : ''}</dd>
      ${r.stackDivine !== undefined ? `<dt>Yığın</dt><dd>${divText(r.stackDivine, r.divine > 0 && r.exalted ? r.exalted / r.divine : exPerDiv)}</dd>` : ''}
      ${r.change7d !== undefined ? `<dt>7 gün</dt><dd class="${r.change7d >= 0 ? 'up' : 'down'}">${r.change7d >= 0 ? '+' : ''}${r.change7d.toFixed(1)}%</dd>` : ''}
    </dl><div class="note">poe.ninja · ${esc(r.overview)} · ${esc(p.at ?? '')}</div>`;
  }
  const listings = r.listings
    .map((l) => `<li>${fmt(l.amount)} ${esc(l.currency)}${l.divine !== undefined ? ` <span class="muted">≈ ${fmt(l.divine)} div</span>` : ''}</li>`)
    .join('');
  return `<dl>
      <dt>En ucuz</dt><dd>${divText(r.minDivine, exPerDiv)}</dd>
      <dt>Orta (ilk ${r.listings.length})</dt><dd>${divText(r.medianDivine, exPerDiv)}</dd>
      <dt>İlan</dt><dd>${r.total}${r.total === 0 ? ' <span class="muted">— benzer ilan yok; filtreler fazla sıkı olabilir</span>' : ''}</dd>
    </dl>
    ${r.relaxed ? `<div class="note">Birebir eşleşen ilan yoktu; ${r.relaxed.of} modun en az ${r.relaxed.min} tanesini tutan ilanlar gösteriliyor.</div>` : ''}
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
    return `<div class="note">Uygulama içi yorum için API anahtarı gerekir. Anahtar yoksa: Claude Desktop’ta PoE2 Companion eklentisini kur (Ayarlar → “Claude Desktop’a bağla”) ve sohbette <b>“son eşyamı yorumla”</b> de; Claude bu eşyayı, build’ini ve fiyatı görür.</div>`;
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

function renderItem(s: AppSnapshot): string {
  const hk = esc(s.settings.overlay.itemHotkey);
  const how = `<div class="note">Oyunda eşyanın üstüne gel, <b>Ctrl+C</b> yap (ayrıntılı modlar için Ctrl+Alt+C), sonra <b>${hk}</b>’ye bas. Uygulama panoyu yalnızca bu tuşa bastığında bir kez okur.${
    s.itemHotkeyRegistered ? '' : ' <span class="error">Eşya kısayolu kayıt edilemedi; Ayarlar’dan başka bir tuş seç.</span>'
  }</div>`;
  const msg = s.captureMessage ? `<div class="error note">${esc(s.captureMessage)}</div>` : '';
  const item = s.item;
  if (!item) return `<section><h3>Eşya</h3>${msg}${how}</section>`;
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
              m.source === 'secondary' ? ' <span class="muted">(ayrı satır; fiyat aramasına girmez)</span>' : ''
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
                    ? ` <span class="${m.delta > 0 ? 'up' : 'down'}">(${m.delta > 0 ? '+' : ''}${m.delta} hedefe göre)</span>`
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
    <section><h3>Build uyumu</h3>${fitBody}</section>
    <section><h3>Fiyat</h3>${renderPrice(item, s)}</section>
    <section><h3>Companion yorumu</h3>${renderReview(item, s)}</section>
    ${history}
    ${how}`;
}

function renderReads(s: AppSnapshot): string {
  const r = s.reads;
  return `
    <section><h3>Client.txt (oyun logu)</h3>
      <dl>
        <dt>Durum</dt><dd>${statusBadge(r.clientLog.status)}${r.clientLog.message ? ` <span class="muted">${esc(r.clientLog.message)}</span>` : ''}</dd>
        <dt>Dosya</dt><dd>${esc(r.clientLog.path || '—')}${r.clientLog.autoDetected ? ' <span class="muted">(otomatik bulundu)</span>' : ''}</dd>
        <dt>Konum</dt><dd>${r.clientLog.bytesOffset.toLocaleString('tr-TR')} bayt</dd>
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
        <dt>Pano</dt><dd>yalnızca <b>${esc(r.clipboard.hotkey)}</b> ile</dd>
        <dt>Okuma sayısı</dt><dd>${r.clipboard.reads}</dd>
        <dt>Son okuma</dt><dd>${esc(r.clipboard.lastReadAt ?? '—')}${
          r.clipboard.lastResult ? ` <span class="muted">(${{ item: 'eşya', 'not-item': 'eşya değil', empty: 'boş' }[r.clipboard.lastResult]})</span>` : ''
        }</dd>
        <dt>Ekran</dt><dd>okunmaz</dd>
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
      <div class="note">Oyun belleği, oyun süreci, ekran ve ağ trafiği okunmaz; oyuna tuş gönderilmez, makro yoktur. Bir kısayol = bir aksiyon.</div>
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

function renderSettings(s: AppSnapshot): string {
  const st = s.settings;
  return `
    <section><h3>Dosya yolları</h3>
      <label for="in-log">Client.txt yolu (boş = otomatik bul)</label>
      <input type="text" id="in-log" value="${esc(st.clientLogPath)}" placeholder="${esc(s.reads.clientLog.path)}" />
      <label for="in-bp">Build Planner klasörü (boş = otomatik bul)</label>
      <input type="text" id="in-bp" value="${esc(st.buildPlannerDir)}" placeholder="${esc(s.reads.buildPlanner.dir)}" />
      <div class="row"><button id="btn-detect">Otomatik bul</button><span id="detect-out" class="muted"></span></div>
    </section>
    <section><h3>Lig ve overlay</h3>
      <label for="in-league">Lig</label>
      <input type="text" id="in-league" value="${esc(st.league)}" list="league-list" />
      <datalist id="league-list">${s.market.leagues.map((l) => `<option value="${esc(l)}"></option>`).join('')}</datalist>
      <label for="in-hotkey">Göster/gizle kısayolu ${s.hotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi — başka bir uygulama kullanıyor olabilir)</span>'}</label>
      <input type="text" id="in-hotkey" value="${esc(st.overlay.hotkey)}" />
      <label for="in-itemhotkey">Eşya kısayolu (oyunda Ctrl+C’den sonra) ${s.itemHotkeyRegistered ? '' : '<span class="error">(kayıt edilemedi)</span>'}</label>
      <input type="text" id="in-itemhotkey" value="${esc(st.overlay.itemHotkey)}" />
      <label class="check"><input type="checkbox" id="in-autoprice" ${st.autoPrice ? 'checked' : ''} /> Eşya yakalanınca fiyatına otomatik bak (tek sorgu)</label>
      <label for="in-opacity">Opaklık (${Math.round(st.overlay.opacity * 100)}%)</label>
      <input type="range" id="in-opacity" min="0.3" max="1" step="0.05" value="${st.overlay.opacity}" />
      <label for="in-contact">User-Agent iletişim bilgisi (isteğe bağlı, boş bırakılabilir)</label>
      <input type="text" id="in-contact" value="${esc(st.networkContact)}" placeholder="ör. e-posta — GGG istekte iletişim bilgisi ister" />
      <div class="row"><button id="btn-save">Kaydet</button><span class="muted">${esc(settingsMessage)}</span></div>
    </section>
    <section><h3>Claude Desktop (API anahtarı gerekmez)</h3>
      <label class="check"><input type="checkbox" id="in-bridge" ${st.mcpBridge ? 'checked' : ''} /> Claude Desktop köprüsünü aç (yalnızca bu bilgisayar)</label>
      <div class="row"><button id="btn-extension" ${s.claudeExtension.available ? '' : 'disabled'}>Claude Desktop’a bağla</button><span class="muted">${esc(
        extensionMessage || (s.claudeExtension.available ? '' : 'Eklenti dosyası bu kurulumda yok.'),
      )}</span></div>
      <div class="note">Claude Desktop’ta PoE2 Companion eklentisini kurar. Sonra Claude sohbetinde “son eşyamı yorumla”, “build’ime göre neyi geliştirmeliyim?” gibi sorular sorabilirsin; yorumu kendi Claude aboneliğin yapar. Uygulama açık ve köprü açık olmalı.</div>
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
      <div class="note">Yalnızca bir eşyada “Companion yorumu al”a bastığında Claude API’ye tek istek gider (eşya metni, build’in ilgili slotları, karakter seviyesi, fiyat sonucu). Maliyet anahtarının hesabından düşer.</div>
    </section>
    <section><h3>Claude API anahtarı</h3>
      <div>${st.hasApiKey ? '<span class="status-reading">● kayıtlı (şifreli)</span>' : '<span class="status-idle">● yok</span>'}</div>
      ${st.secretStorageAvailable ? '' : '<div class="error note">Windows güvenli depolama kullanılamıyor; anahtar kaydedilemez.</div>'}
      <div class="row"><input type="password" id="in-key" placeholder="sk-ant-…" autocomplete="off" /><button id="btn-key">Kaydet</button>${
        st.hasApiKey ? '<button id="btn-key-clear">Sil</button>' : ''
      }</div>
      <div class="note">Anahtar Electron safeStorage (Windows DPAPI) ile şifrelenip yalnızca bu bilgisayarda saklanır; arayüze geri gönderilmez.</div>
    </section>`;
}

function render(): void {
  if (!snap) return;
  const short = (k: string) => k.replace(/CommandOrControl|CmdOrCtrl/g, 'Ctrl');
  document.getElementById('hotkey-hint')!.textContent = `${short(snap.settings.overlay.hotkey)} · eşya ${short(snap.settings.overlay.itemHotkey)}`;
  document.getElementById('btn-clickthrough')!.classList.toggle('on', snap.settings.overlay.clickThrough);
  const scroll = content.scrollTop;
  const html =
    tab === 'status'
      ? renderStatus(snap)
      : tab === 'item'
        ? renderItem(snap)
        : tab === 'reads'
          ? renderReads(snap)
          : tab === 'market'
            ? renderMarket(snap)
            : renderSettings(snap);
  content.innerHTML = html;
  content.scrollTop = scroll;
  wire();
}

function setTab(t: Tab): void {
  tab = t;
  settingsMessage = '';
  extensionMessage = '';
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
  document.getElementById('btn-market')?.addEventListener('click', () => void api.refreshMarket());
  content.querySelectorAll<HTMLButtonElement>('[data-price]').forEach((b) =>
    b.addEventListener('click', () => void api.priceItem(Number(b.dataset['price']))),
  );
  content.querySelectorAll<HTMLButtonElement>('[data-review]').forEach((b) =>
    b.addEventListener('click', () => {
      b.disabled = true;
      void api.reviewItem(Number(b.dataset['review']));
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
  document.getElementById('btn-extension')?.addEventListener('click', async () => {
    extensionMessage = 'açılıyor…';
    render();
    extensionMessage = (await api.installClaudeExtension()).message;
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
      league: val('in-league'),
      networkContact: val('in-contact'),
      autoPrice: checked('in-autoprice'),
      mcpBridge: checked('in-bridge'),
      overlay: { hotkey: val('in-hotkey'), itemHotkey: val('in-itemhotkey'), opacity: Number(val('in-opacity')) },
    });
    settingsMessage = 'kaydedildi';
    render();
  });
  document.getElementById('btn-key')?.addEventListener('click', async () => {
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
api.onShowItem(() => setTab('item'));
document.getElementById('btn-hide')!.addEventListener('click', () => void api.hideOverlay());
document.getElementById('btn-clickthrough')!.addEventListener('click', () => {
  if (snap) void api.setClickThrough(!snap.settings.overlay.clickThrough);
});

api.onSnapshot((s) => {
  snap = s;
  // Do not wipe a settings form the user is typing into.
  if (tab === 'settings' && content.contains(document.activeElement)) return;
  render();
});
void api.getSnapshot().then((s) => {
  snap = s;
  render();
});
