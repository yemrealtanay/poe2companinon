export function gameTitle(name:string){
 return /^Path of Exile 2(?:\s*\((?:Steam|DirectX\s*1[12]|DX1[12]|Vulkan|Windowed|Windowed Fullscreen|x64)\))*$/i.test(name.trim())
}
// Ignore title bars and borders. A black client can still have a non-empty thumbnail.
export function hasPicture(bgra:Uint8Array){
 if(bgra.length!==80*48*4)return false;
 let bright=0,low=255,high=0;
 for(let y=6;y<44;y++)for(let x=5;x<75;x++){
  const i=4*(y*80+x);
  if(!bgra[i+3])continue;
  const v=Math.max(bgra[i]!,bgra[i+1]!,bgra[i+2]!);
  low=Math.min(low,v);high=Math.max(high,v);
  if(v>26)bright++
 }
 return high-low>16&&bright>=8
}
