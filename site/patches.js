/* global document */
const repository = 'yemrealtanay/poe2companinon';
const api = 'https://api.github.com/repos/' + repository + '/releases';
function appendText(parent, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}

function versionCard(release, latest) {
  const card = document.createElement('details');
  card.open = latest;
  const summary = appendText(card, 'summary', release.tag_name);
  if (latest) appendText(summary, 'strong', 'Güncel');
  const date = new Date(release.published_at);
  if (Number.isFinite(date.valueOf())) appendText(summary, 'time', date.toLocaleDateString('tr-TR', { dateStyle: 'long' }));
  let list;
  for (const raw of String(release.body || '').split(/\r?\n/)) {
    const line = raw.trim().replace(/\*\*|\x60/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
    if (/^#{1,6}\s*İndir/.test(line)) break;
    if (/^#{1,6}\s/.test(line)) {
      appendText(card, 'h3', line.replace(/^#+\s+/, ''));
      list = undefined;
    } else if (/^[-*]\s/.test(line)) {
      list ??= appendText(card, 'ul', '');
      appendText(list, 'li', line.slice(2));
    } else if (line) {
      appendText(card, 'p', line);
      list = undefined;
    }
  }
  appendText(card, 'a', 'Sürüm dosyaları ↗').href =
    'https://github.com/' + repository + '/releases/tag/' + encodeURIComponent(release.tag_name);
  return card;
}

async function loadVersions() {
  const response = await fetch(api + '/latest');
  if (!response.ok) return;
  const latest = await response.json();
  if (!latest.tag_name) return;
  const setup = latest.assets?.find(a => a.name === 'PoE2-Companion-Setup.exe');
  const mb = setup?.size ? ' · ' + Math.round(setup.size / 1048576) + ' MB' : '';
  document.querySelectorAll('#dl-meta, .dl-meta').forEach(el => {
    el.textContent = latest.tag_name + ' · Kurulum' + mb;
  });
  const versions = document.getElementById('versions');
  versions.replaceChildren(versionCard(latest, true));
  const history = await fetch(api + '?per_page=20');
  if (!history.ok) return;
  for (const r of await history.json()) {
    if (!r.draft && !r.prerelease && r.tag_name && r.tag_name !== latest.tag_name)
      versions.append(versionCard(r, false));
  }
}
// Keep the embedded notes and direct downloads usable offline or on rate limits.
loadVersions().catch(() => {});
