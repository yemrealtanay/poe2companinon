import {it,expect} from 'vitest';
import {gameTitle,hasPicture} from '../src/shared/gameCapture';
it('accepts game window variants but rejects other titles',()=>{
 for(const name of ['Path of Exile 2','Path of Exile 2 (Steam) (Windowed)','Path of Exile 2 (DX12)','Path of Exile 2 (Vulkan)'])expect(gameTitle(name)).toBe(true);
 for(const name of ['Path of Exile','Path of Exile 2 - Chrome','Path of Exile 2 (Wiki)','Path of Exile 20'])expect(gameTitle(name)).toBe(false)
});
it('rejects blank clients even with a bright title bar',()=>{
 const pixels=new Uint8Array(80*48*4);
 pixels.fill(255,0,80*5*4);
 expect(hasPicture(pixels)).toBe(false);
 for(let i=0;i<pixels.length;i+=4)pixels[i+3]=255;
 expect(hasPicture(pixels)).toBe(false);
 pixels.fill(150,80*24*4,80*25*4);
 expect(hasPicture(pixels)).toBe(true)
});
