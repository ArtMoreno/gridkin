[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string] $PackageName,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string] $Publisher,

  [Parameter(Mandatory = $true)]
  [ValidateNotNullOrEmpty()]
  [string] $PublisherDisplayName,

  [ValidatePattern('^\d+\.\d+\.\d+\.\d+$')]
  [string] $Version = '0.3.0.0'
)

$ErrorActionPreference = 'Stop'
$env:WINAPP_CLI_TELEMETRY_OPTOUT = '1'

function ConvertTo-XmlAttributeValue {
  param([Parameter(Mandatory = $true)][string] $Value)

  return [System.Security.SecurityElement]::Escape($Value)
}

$repositoryRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$outputRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot 'out'))
$layoutRoot = [System.IO.Path]::GetFullPath((Join-Path $outputRoot 'layout'))
$manifestPath = Join-Path $layoutRoot 'AppxManifest.xml'
$executablePath = Join-Path $repositoryRoot 'src-tauri\target\release\gridkin.exe'
$outputPath = Join-Path $outputRoot "GridKin_$($Version)_x64.msix"

if (-not $outputRoot.StartsWith($PSScriptRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
  throw 'The Store output directory resolved outside the store workspace.'
}

if (-not (Test-Path -LiteralPath $executablePath -PathType Leaf)) {
  throw 'The release executable is missing. Run npm run desktop:build first.'
}

$winApp = Get-Command 'winapp.exe' -ErrorAction Stop

if (Test-Path -LiteralPath $outputRoot) {
  Remove-Item -LiteralPath $outputRoot -Recurse -Force
}

New-Item -ItemType Directory -Path (Join-Path $layoutRoot 'Assets') -Force | Out-Null
Copy-Item -LiteralPath $executablePath -Destination (Join-Path $layoutRoot 'gridkin.exe')

$assetMap = @{
  'StoreLogo.png' = 'StoreLogo.png'
  'Square44x44Logo.png' = 'Square44x44Logo.png'
  'Square71x71Logo.png' = 'Square71x71Logo.png'
  'Square150x150Logo.png' = 'Square150x150Logo.png'
}

foreach ($asset in $assetMap.GetEnumerator()) {
  $source = Join-Path $repositoryRoot "src-tauri\icons\$($asset.Value)"
  $destination = Join-Path $layoutRoot "Assets\$($asset.Key)"
  if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
    throw "Required Store asset is missing: $source"
  }
  Copy-Item -LiteralPath $source -Destination $destination
}

$templatePath = Join-Path $PSScriptRoot 'Package.appxmanifest.template.xml'
$manifest = Get-Content -Raw -LiteralPath $templatePath -Encoding utf8
$manifest = $manifest.Replace('__PACKAGE_NAME__', (ConvertTo-XmlAttributeValue $PackageName))
$manifest = $manifest.Replace('__PUBLISHER__', (ConvertTo-XmlAttributeValue $Publisher))
$manifest = $manifest.Replace(
  '__PUBLISHER_DISPLAY_NAME__',
  (ConvertTo-XmlAttributeValue $PublisherDisplayName)
)
$manifest = $manifest.Replace('__VERSION__', $Version)

if ($manifest -match '__[A-Z_]+__') {
  throw 'The generated manifest still contains an unresolved template value.'
}

$manifest | Set-Content -LiteralPath $manifestPath -Encoding utf8
[xml](Get-Content -Raw -LiteralPath $manifestPath -Encoding utf8) | Out-Null

& $winApp.Source package $layoutRoot `
  --manifest $manifestPath `
  --output $outputPath `
  --executable 'gridkin.exe' `
  --skip-pri

if ($LASTEXITCODE -ne 0) {
  throw "winapp package failed with exit code $LASTEXITCODE."
}

if (-not (Test-Path -LiteralPath $outputPath -PathType Leaf)) {
  throw 'The Store MSIX package was not created.'
}

$hash = Get-FileHash -Algorithm SHA256 -LiteralPath $outputPath
[PSCustomObject]@{
  Package = $outputPath
  SHA256 = $hash.Hash
  IdentityName = $PackageName
  Publisher = $Publisher
  Version = $Version
}
