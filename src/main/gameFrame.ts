import {execFile} from 'node:child_process';
import {join} from 'node:path';
import {desktopCapturer,nativeImage,type NativeImage} from 'electron';
import {gameTitle,hasPicture} from '../shared/gameCapture';

// PW_CLIENTONLY | PW_RENDERFULLCONTENT. No desktop or foreground-window fallback.
const clientScript=String.raw`$ErrorActionPreference='Stop'
$game=Get-Process -Name PathOfExile,PathOfExileSteam,PathOfExile_x64,PathOfExile_x64Steam,PathOfExileEGS,PathOfExile_x64EGS -ErrorAction SilentlyContinue |
 Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle -match '^Path of Exile 2(?:$|\s|\()' } | Select-Object -First 1
if(!$game){exit 2}
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class GameWindow {
 [StructLayout(LayoutKind.Sequential)] public struct Rect { public int left,top,right,bottom; }
 [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr hwnd,out Rect rect);
 [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd,IntPtr dc,uint flags);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr dpi);
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hwnd,out uint owner);
}
'@
$null=[GameWindow]::SetThreadDpiAwarenessContext([IntPtr](-4))
$hwnd=$game.MainWindowHandle
if([GameWindow]::IsIconic($hwnd)){exit 3}
$r=New-Object GameWindow+Rect
if(![GameWindow]::GetClientRect($hwnd,[ref]$r) -or $r.right -lt 320 -or $r.bottom -lt 200 -or $r.right*$r.bottom -gt 34000000){exit 4}
$bmp=[Drawing.Bitmap]::new($r.right,$r.bottom,[Drawing.Imaging.PixelFormat]::Format24bppRgb)
$g=[Drawing.Graphics]::FromImage($bmp)
$dc=$g.GetHdc()
try{
 [uint32]$owner=0
 $null=[GameWindow]::GetWindowThreadProcessId($hwnd,[ref]$owner)
 if($owner -ne $game.Id -or $game.HasExited){exit 4}
 if(![GameWindow]::PrintWindow($hwnd,$dc,3)){exit 4}
}finally{$g.ReleaseHdc($dc);$g.Dispose()}
$scale=[Math]::Min(1.0,[Math]::Min(2560.0/$r.right,1080.0/$r.bottom))
if($scale -lt 1){
 $small=[Drawing.Bitmap]::new($bmp,[int]($scale*$r.right),[int]($scale*$r.bottom))
 $bmp.Dispose()
 $bmp=$small
}
$mem=[IO.MemoryStream]::new()
$bmp.Save($mem,[Drawing.Imaging.ImageFormat]::Png)
$mem.Position=0
$mem.CopyTo([Console]::OpenStandardOutput())
$mem.Dispose()
$bmp.Dispose()`;
type Result=NativeImage|'game'|'capture'|'minimized';
function valid(frame:NativeImage){
 if(frame.isEmpty())return false;
 const {width,height}=frame.getSize();
 if(width<320||height<200)return false;
 return hasPicture(frame.resize({width:80,height:48}).toBitmap({scaleFactor:1}));
}
function clientFrame():Promise<Result>{
 return new Promise(resolve=>{
  execFile(join(process.env.SystemRoot??'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),
   ['-NoProfile','-NonInteractive','-Command',clientScript],
   {windowsHide:true,encoding:'buffer',timeout:6500,maxBuffer:16*1024*1024},(err,bytes)=>{
    if(err)return resolve(err.code===2?'game':err.code===3?'minimized':'capture');
    try{
     const frame=nativeImage.createFromBuffer(bytes);
     resolve(valid(frame)?frame:'capture');
    }catch{resolve('capture')}
   });
 })
}
export async function gameFrame():Promise<Result>{
 let reason:'game'|'capture'='game';
 try{
  const windows=await desktopCapturer.getSources({types:['window'],thumbnailSize:{width:2560,height:1080},fetchWindowIcons:false});
  for(const win of windows){
   if(!gameTitle(win.name))continue;
   reason='capture';
   if(valid(win.thumbnail))return win.thumbnail;
  }
 }catch{reason='capture'}
 if(process.platform!=='win32')return reason;
 const second=await clientFrame();
 return second==='game'?reason:second
}
