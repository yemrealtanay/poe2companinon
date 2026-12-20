import type { AppSnapshot, SourceStatus } from '../../shared/ipc';

type Tab = 'status' | 'reads' | 'market' | 'settings';

const api = window.companion;
const content = document.getElementById('content')!;
let snap: AppSnapshot | null = null;
let tab: Tab = 'status';
let settingsMessage = '';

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
      s.aiAvailable ? 'Etkin.' : 'Faz 1’de gelecek. API anahtarını şimdiden Ayarlar’dan girebilirsin; şifreli saklanır.'
    }</div></section>`;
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
      <div>${statusBadge('idle').replace('boş', 'kapalı')}</div>
      <div class="note">${esc(r.clipboard.note)}</div>
    </section>
    <section><h3>Ağ</h3>
      <dl>
        <dt>Sunucular</dt><dd>${r.network.hosts.map(esc).join(', ')}</dd>
        <dt>User-Agent</dt><dd>${esc(r.network.userAgent)}</dd>
      </dl>
      <div class="note">İstekler yalnızca Market sekmesinde “Yenile”ye bastığında yapılır; rate-limit başlıklarına uyulur ve sonuçlar önbelleğe alınır.</div>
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
      <label for="in-opacity">Opaklık (${Math.round(st.overlay.opacity * 100)}%)</label>
      <input type="range" id="in-opacity" min="0.3" max="1" step="0.05" value="${st.overlay.opacity}" />
      <label for="in-contact">User-Agent iletişim bilgisi (isteğe bağlı, boş bırakılabilir)</label>
      <input type="text" id="in-contact" value="${esc(st.networkContact)}" placeholder="ör. e-posta — GGG istekte iletişim bilgisi ister" />
      <div class="row"><button id="btn-save">Kaydet</button><span class="muted">${esc(settingsMessage)}</span></div>
    </section>
    <section><h3>Claude API anahtarı (Faz 1)</h3>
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
  document.getElementById('hotkey-hint')!.textContent = snap.settings.overlay.hotkey;
  document.getElementById('btn-clickthrough')!.classList.toggle('on', snap.settings.overlay.clickThrough);
  const html =
    tab === 'status' ? renderStatus(snap) : tab === 'reads' ? renderReads(snap) : tab === 'market' ? renderMarket(snap) : renderSettings(snap);
  content.innerHTML = html;
  wire();
}

function val(id: string): string {
  return (document.getElementById(id) as HTMLInputElement | null)?.value ?? '';
}

function wire(): void {
  document.getElementById('btn-market')?.addEventListener('click', () => void api.refreshMarket());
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
      overlay: { hotkey: val('in-hotkey'), opacity: Number(val('in-opacity')) },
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

document.querySelectorAll<HTMLButtonElement>('#tabs button').forEach((b) =>
  b.addEventListener('click', () => {
    tab = b.dataset['tab'] as Tab;
    settingsMessage = '';
    document.querySelectorAll('#tabs button').forEach((x) => x.classList.toggle('active', x === b));
    render();
  }),
);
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
