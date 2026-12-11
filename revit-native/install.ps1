$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
dotnet build .\MEMO.Revit.csproj -c Release
if ($LASTEXITCODE -ne 0) { throw 'Build failed. Install .NET 10 SDK and check Revit 2027 API references.' }
$dll = (Resolve-Path '.\bin\Release\net10.0-windows\MEMO.Revit.dll').Path
$dir = Join-Path $env:APPDATA 'Autodesk\Revit\Addins\2027'
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$assembly = [System.Security.SecurityElement]::Escape($dll)
@"
<?xml version="1.0" encoding="utf-8"?>
<RevitAddIns><AddIn Type="Command">
<Name>MEMO Import Native Floors</Name>
<Assembly>$assembly</Assembly>
<AddInId>c5f114aa-f836-4d49-b867-3456cd2a3fa7</AddInId>
<FullClassName>MEMO.Revit.ImportFloors</FullClassName>
<VendorId>MEMO</VendorId>
<VendorDescription>MEMO Studio</VendorDescription>
</AddIn></RevitAddIns>
"@ | Set-Content -Encoding UTF8 (Join-Path $dir 'MEMO.NativeFloors.addin')
Write-Host 'Installed. Restart Revit 2027. Add-Ins > External Tools > MEMO Import Native Floors.'
