import { english } from './translations';

type Language = 'en'|'tr';
let current: Language = 'tr';
const patterns: [RegExp,string][] = [
  [/^İlk (\d+) aramayı karşılaştır$/, 'Compare the first $1 searches'],
  [/^Trade’de aç ↗ · en çok (.*)$/, 'Open on Trade ↗ · up to $1'],
  [/^Yeni sürüm (.*)$/, 'New version $1'],
  [/^\(sende (.*)\)$/, '(installed $1)'],
  [/^Resmi trade sitesi · çevrimiçi ilanlar, ucuzdan pahalıya · (.*)\. Fiyatlar ilan fiyatıdır, satış değil\.$/, 'Official Trade · online, lowest first · $1. Asking prices only.'],
  [/^([\d.]+) bayt$/, '$1 bytes'],
  [/^Lig: (.*)$/, 'League: $1'],
  [/^Opaklık (.*)$/, 'Opacity $1'],
  [/^(.+) · Savunma$/, '$1 · Defence'],
  [/^(.+) · eşya (.+) · giyili (.+)$/,'$1 · item $2 · gear $3'],
  [/^(.+) API anahtarı$/,'$1 API key'],
  [/^(.+) — yorum başı (.+)$/,'$1 — $2 per review'],
  [/^alan seviyesi (\d+)$/,'area level $1'],
  [/^(.+) · seviye (\d+)$/,'$1 · level $2'],
  [/^(.+) · (\d+) pasif(.*)$/,'$1 · $2 passives'],
  [/^(.+) · (\d+) kayıtlı parça · 1. silah seti, ana silah hariç$/,'$1 · $2 items · weapon set 1, excluding main hand'],
  [/^(.+) · (\d+) stat filtresi · (\d+) yakın ilan (.*)$/,'$1 · $2 stat filters · $3 similar listings'],
  [/^Medyan (.+)$/,'Median $1'],
  [/^Taban: (.*)$/,'Base: $1'],
  [/^(.+) — seviye (.+)$/,'$1 — level $2'],
  [/^güncellendi (.*)$/,'Updated $1'],
  [/^\(son: (.*)\)$/,'(latest: $1)'],
  [/^(.+) ilan$/,'$1 listings'],
  [/^(.+) · Seçili$/,'$1 · Selected'],
  [/^(.+) için yeni support:$/,'New support for $1:'],
  [/^Planda artık yok: (.+)$/,'Removed from plan: $1'],
  [/^Trade eşleştiremedi. Bu modu kaldır: (.+)$/,'Unsupported Trade filter. Deselect $1'],
  [/^Geçersiz aralık: (.+)$/,'Invalid range: $1'],
  [/^(.+) · eşya için Ctrl\+C, (.+)$/,'$1 · item: Ctrl+C, $2'],
];
export function translate(source:string):string {
  const key = source.trim();
  if (!key) return source;
  let value = Object.hasOwn(english,key) ? english[key] : undefined;
  if (!value) for (const [pattern,replacement] of patterns) {
    if (pattern.test(key)) { value=key.replace(pattern,replacement); break; }
  }
  return value ? source.replace(key,()=>value!) : source;
}

// Only replace visible text. Do not serialize markup, rewrite form values or touch IPC payloads.
const originals = new WeakMap<Text,{tr:string;en:string}>();
const attributes = new WeakMap<Element,Map<string,string>>();
function localize(node:Node) {
  if (node instanceof Text) {
    if (node.parentElement?.closest('textarea,code,pre,script,style,.mods,.history,[data-item]')) return;
    const pair = originals.get(node);
    const tr = pair && node.data===pair.en ? pair.tr : node.data;
    const en = translate(tr);
    if (en!==tr) originals.set(node,{tr,en});
    const value = current==='en'?en:tr;
    if (node.data!==value) node.data=value;
    return;
  }
  if (!(node instanceof Element)) return;
  for (const attr of ['placeholder','title','aria-label']) {
    const val=node.getAttribute(attr);
    if (!val) continue;
    const map=attributes.get(node) ?? new Map<string,string>();
    const original=map.get(attr) ?? val;
    map.set(attr,original);
    attributes.set(node,map);
    const value=current==='en'?translate(original):original;
    if (value!==val) node.setAttribute(attr,value);
  }
  node.childNodes.forEach(localize);
}
const observer = new MutationObserver(records=>{
  for(const r of records) {
    if (r.type==='childList') r.addedNodes.forEach(localize);
    else localize(r.target);
  }
});
export function setLanguage(language:Language) {
  if (language===current) return;
  observer.disconnect();
  current=language;
  document.documentElement.lang=language;
  localize(document.body);
  if (language==='en') observer.observe(document.body,{childList:true,subtree:true,characterData:true});
}
