import {execFile} from 'node:child_process';
import {join} from 'node:path';

// Fixed WinRT script. Only a base64 PNG passes over stdin, never a command argument.
const script=String.raw`$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$null=[Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
$null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
$task=([System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetGenericArguments().Count -eq 1})[0]
function Wait-Result($op,$type){$task.MakeGenericMethod($type).Invoke($null,@($op)).GetAwaiter().GetResult()}
$bytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())
$stream=[System.IO.WindowsRuntimeStreamExtensions]::AsRandomAccessStream([IO.MemoryStream]::new($bytes))
$d=Wait-Result ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
$b=Wait-Result ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
$lang=[Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]::new('en-US')
$o=[Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
if(!$o){$o=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()}
$r=Wait-Result ($o.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult])
$r.Lines | ForEach-Object Text`;
let active=false;
export async function templeOcr(png:unknown):Promise<string>{
 if(process.platform!=='win32'||active||typeof png!=='string'||png.length>3000000||!png.startsWith('iVBORw0KGgo')||!/^[a-zA-Z0-9+/=]+$/.test(png))return '';
 active=true;
 try{
  return await new Promise<string>(resolve=>{
   const child=execFile(join(process.env.SystemRoot??'C:/Windows','System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:8000,maxBuffer:32768},(err,out)=>resolve(err?'':out));
   child.stdin?.on('error',()=>{});child.stdin?.end(png);
  });
 }finally{active=false}
}
