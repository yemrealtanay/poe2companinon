// Trade2 category IDs. Spellcasting staves and melee quarterstaves are separate.
const categories: Record<string,string> = {
  staff:'weapon.staff', staves:'weapon.staff', staffs:'weapon.staff',
  quarterstaff:'weapon.warstaff',quarterstaves:'weapon.warstaff',warstaves:'weapon.warstaff',
  wands:'weapon.wand', sceptres:'weapon.sceptre', bows:'weapon.bow',crossbows:'weapon.crossbow',
  spears:'weapon.spear',flails:'weapon.flail',claws:'weapon.claw',daggers:'weapon.dagger',
  talismans:'weapon.talisman',traps:'weapon.trap',
  'one hand swords':'weapon.onesword','two hand swords':'weapon.twosword',
  'one hand maces':'weapon.onemace','two hand maces':'weapon.twomace',
  'one hand axes':'weapon.oneaxe','two hand axes':'weapon.twoaxe',
  helmets:'armour.helmet','body armours':'armour.chest',gloves:'armour.gloves',boots:'armour.boots',
  shields:'armour.shield',bucklers:'armour.buckler',foci:'armour.focus',quivers:'armour.quiver',
  rings:'accessory.ring',amulets:'accessory.amulet',belts:'accessory.belt',jewels:'jewel',
  charms:'flask.charm','life flasks':'flask.life','mana flasks':'flask.mana'
};
export function gearCategory(itemClass?:string,base?:string):string|undefined {
  const key=itemClass?.trim().toLowerCase().replace(/-handed /g,' hand ') ?? '';
  if(Object.hasOwn(categories,key)) return categories[key];
  if(/\bquarterstaff$/i.test(base ?? '')) return 'weapon.warstaff';
  if(/\bstaff$/i.test(base ?? '')) return 'weapon.staff';
  return undefined;
}
