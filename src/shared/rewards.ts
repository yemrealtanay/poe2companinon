export interface Reward {id:string;name:string;cat:string}
export interface Detection {
  options:Reward[]; id:string;count:number;uncertain:boolean;
  icon:string; x:number;y:number;score:number;
}
export interface RewardScan { hits:Detection[]; preview?:string; error?:'game'|'file'|'minimized'|'capture'|'loading'|'consent' }
export interface Quotes {league:string;prices:Record<string,number>;failed:string[];at:string}
export function cost(unit:number|undefined,count:number,chaos:number|undefined){
  if(!unit||!Number.isFinite(unit)||unit<=0||!Number.isInteger(count)||count<1||count>99999)return;
  const divine=unit*count;
  return {divine,chaos:chaos&&chaos>0&&Number.isFinite(chaos)?divine/chaos:undefined};
}
