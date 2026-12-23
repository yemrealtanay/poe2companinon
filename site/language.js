/* global location, document */
const pageLanguage = document.documentElement.lang;
const explicitLanguage = new URL(location.href).searchParams.get('lang');
let language = navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en';
try {
  language = localStorage.getItem('companion-language') || language;
  if (['tr', 'en'].includes(explicitLanguage)) localStorage.setItem('companion-language',explicitLanguage);
} catch { /* navigation still works without storage */ }
if (['tr','en'].includes(explicitLanguage)) language = explicitLanguage;
else if (pageLanguage === 'en') language = 'en';
if (language !== pageLanguage) location.replace((language === 'en' ? 'en.html' : './?lang=tr') + location.hash);
document.addEventListener('DOMContentLoaded',()=>{
  const link = document.querySelector('.language');
  const sync = () => { link.hash = location.hash; };
  sync();
  globalThis.addEventListener('hashchange',sync);
});
