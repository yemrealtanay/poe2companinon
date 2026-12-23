import { gearCategory } from '../../shared/categories';
import type { ItemView } from '../../shared/ipc';
import { currencies, type CustomTrade } from '../../shared/tradeEditor';

const drafts = new Map<number, Record<string,string>>();
export function tradeForm(item:ItemView,esc:(s:unknown)=>string):string {
  if (!item.tradeRows?.length || !item.base) return '';
  const draft = drafts.get(item.id) ?? {};
  function check(name:string, def:boolean) {
    return '<input type="checkbox" name="'+name+'" '+((draft[name] ?? String(def))==='true'?'checked':'')+'>';
  }
  function range(key:string,initial='',price=false) {
    return ['min','max'].map(side=>'<input type="number" step="any" '+(price?'min="0" ':'')+
      'name="'+key+side+'" aria-label="'+side+'" placeholder="'+side+'" value="'+
      esc(draft[key+side] ?? (side==='min'?initial:''))+'">').join('');
  }
  const category = item.rarity==='Unique' ? undefined : gearCategory(item.itemClass,item.base);
  const options = '<select aria-label="Trade mode" name="mode"><option value="available">Instant Buyout and In Person</option><option value="securable" '+(draft.mode==='securable'?'selected':'')+'>Instant Buyout</option></select>' +
    (category ? '<label class="check">'+check('exact',false)+' '+esc(item.base)+' · '+(document.documentElement.lang==='en'?'Exact base':'Tam taban')+'</label>' : '');
  const lines = item.tradeRows.map((r,i)=>{
    const total = r.parts.reduce((n,p)=>n+p.value,0);
    const active = r.parts.reduce((n,p,j)=>n+((draft['part'+j] ?? String(p.enabled))==='true'?p.value:0),0);
    const parts = r.parts.map((p,j)=>'<label>'+check('part'+j,p.enabled)+esc(p.source)+' +'+p.value+'</label>').join(' ');
    const initial = r.parts.length ? String(active) : '';
    return '<div class="filter-line"><label>'+check('use'+i,r.enabled)+esc(r.label)+(parts?' · '+total:'')+'</label>'+
      (r.numeric?range('r'+i,initial):'')+'</div>'+(parts?'<div class="note">'+parts+' · Seçili <b id="life-sum">'+active+'</b></div>':'');
  }).join('');
  return '<form id="trade-edit" data-item-id="'+item.id+'"><div class="note">Boş sınırlar uygulanmaz. Ayrıntılı prefix ve suffix için Ctrl+Alt+C. Life kaynağı değişince minimum yeniden hesaplanır.</div>'+options+
    lines+'<div class="filter-line"><select name="currency">'+currencies.map(c=>'<option value="'+c+'" '+(draft.currency===c?'selected':'')+'>'+(c||'Tüm para birimleri')+'</option>').join('')+
    '</select>'+range('price','',true)+'</div><button '+(item.price.status==='loading'?'disabled':'')+'>Filtrelerle ara</button> <span class="error"></span></form>';
}
export function wireTrade(item:ItemView,send:(edit:CustomTrade)=>void) {
  const form = document.querySelector<HTMLFormElement>('#trade-edit');
  const rows = item.tradeRows;
  if (!form || !rows) return;
  const field = (name:string)=>form.elements.namedItem(name) as HTMLInputElement;
  const val = (name:string)=>field(name)?.value;
  form.oninput = e=>{
    const input = e.target as HTMLInputElement;
    if (input.name.startsWith('part')) {
      const sum = rows[0]!.parts.reduce((n,p,j)=>n+(field('part'+j).checked?p.value:0),0);
      field('r0min').value=String(sum);
      field('use0').checked=sum>0;
      form.querySelector('#life-sum')!.textContent=String(sum);
    }
    const values: Record<string,string> = {};
    form.querySelectorAll<HTMLInputElement>('input,select').forEach(f=>values[f.name]=f.type==='checkbox'?String(f.checked):f.value);
    drafts.set(item.id,values);
    if (drafts.size>50) drafts.delete(drafts.keys().next().value!);
  };
  form.onsubmit=e=>{
    e.preventDefault();
    const bounds=(key:string)=>({
      ...(val(key+'min') && {min:Number(val(key+'min'))}),
      ...(val(key+'max') && {max:Number(val(key+'max'))})
    });
    const edit={exactBase:field('exact')?.checked,instantOnly:val('mode')==='securable',rows:rows.map((_,i)=>({enabled:field('use'+i).checked,...bounds('r'+i)})),
      price:bounds('price'),currency:val('currency')};
    if ([edit.price,...edit.rows.filter(r=>r.enabled)].some(r=>r.min!==undefined && r.max!==undefined && r.min>r.max)) {
      form.querySelector('.error')!.textContent='Min, max değerini aşamaz.';
      return;
    }
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    send(edit);
  };
}
