# Backup Postgres (Docker) → ./backups/bricodari_YYYYMMDD_HHMMSS.sql.gz
param(
  [string]$ComposeFile = "docker-compose.yml",
  [string]$Service = "db",
  [string]$DbUser = "bricodari",
  [string]$DbName = "bricodari_prices",
  [string]$OutDir = "backups"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$outFile = Join-Path $OutDir "bricodari_$stamp.sql"

Write-Host "Dump $DbName → $outFile"
docker compose -f $ComposeFile exec -T $Service pg_dump -U $DbUser $DbName | Set-Content -Encoding utf8 $outFile

if (Get-Command gzip -ErrorAction SilentlyContinue) {
  gzip -f $outFile
  Write-Host "OK $($outFile).gz"
} else {
  Write-Host "OK $outFile (installe gzip pour compresser)"
}
