$ErrorActionPreference='Stop'
$roots=@($env:RAPHAEL_REUSE)+@(Get-ChildItem -LiteralPath .. -Directory | Where-Object Name -Match '^(Raphael[ _-]?Sensei|MangaLocal)' | ForEach-Object FullName)
foreach($root in $roots){
 if(!$root -or !(Test-Path -LiteralPath "$root\assets.json")){continue}
 $source=(Resolve-Path -LiteralPath $root).Path
 if($source -eq $PWD.Path){continue}
 $archive="$source\runtime\node.zip"
 if((Test-Path -LiteralPath $archive) -and [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($archive))).Replace('-','') -eq '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'){
   Copy-Item -LiteralPath $archive -Destination runtime\node.zip
   exit 0
 }
 $node="$source\runtime\node-v24.24.0-win-x64\node.exe"
 if(Test-Path -LiteralPath $node){
   $probe=Join-Path $env:TEMP "check-$PID.exe"
   Copy-Item -LiteralPath $node -Destination $probe
   try{
     if([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([IO.File]::ReadAllBytes($probe))).Replace('-','') -eq '48D1892809AC34D21AED7B21B3FBF6D6A4273B34A6637215E02F2D8FCEFCB38E'){
       & $probe lib/recover.mjs runtime $source
       if($LASTEXITCODE -eq 0){exit 0}
     }
   }finally{Remove-Item -LiteralPath $probe}
 }
}
exit 1
