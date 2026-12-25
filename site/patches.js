/* global document */
const english = document.documentElement.lang === 'en';
const englishNotes = {
  'v0.13.1':'Windowed capture fallback for Rewards and Temple. Open a local PNG or JPEG in Rewards if capture fails.',
  'v0.13.0':'Temple History compares rooms, connections, visible tiers and selected bonuses across your last 30 scans per league.',
  'v0.12.1':'Fixed detection of smaller Temple maps and added automatic card detection in the left panel.',
  'v0.12.0':'Scan a Temple layout locally, review rooms and connections, and compare up to three placement suggestions. Card recognition is experimental.',
  'v0.11.0':'Opt into F9 reward scans. Compare Chaos and Divine totals or Chaos per 1,000 Tribute. Verify quantities and tiers. No AI or image uploads.',
  'v0.10.0':'Import local plans and gear, compare two craft scenarios, review resistance gaps after deaths and track gear decisions. No PoB installation required.',
  'v0.9.10':'Browse 25 areas in Campaign, see Chaos equivalents and recover your last logged character level.',
  'v0.9.9':'Count is optional. All selected filters must match unless you enable Count and set a minimum.',
  'v0.9.8':'Early Access · Choose English or Turkish in Settings. Use Feedback to report bugs, request features or suggest translations.',
  'v0.9.7':'Check items with F8. Choose mods, total Life, bounds and currency. Get campaign reward hints in 25 zones.',
  'v0.9.0':'Upgrade Finder compares live offers against your gear, resistances and budget.',
  'v0.8.0':'Explore your defences and compare gear upgrades.',
};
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
  if (latest) appendText(summary, 'strong', english ? 'Latest' : 'Güncel');
  const date = new Date(release.published_at);
  if (Number.isFinite(date.valueOf())) appendText(summary, 'time', date.toLocaleDateString(english ? 'en-GB' : 'tr-TR', { dateStyle: 'long' }));
  let list;
  for (const raw of String(english ? englishNotes[release.tag_name] || 'Original notes in Turkish on GitHub.' : release.body || '').split(/\r?\n/)) {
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
  appendText(card, 'a', english ? 'Release files ↗' : 'Sürüm dosyaları ↗').href =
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
    el.textContent = latest.tag_name + (english ? ' · Installer' : ' · Kurulum') + mb;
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
