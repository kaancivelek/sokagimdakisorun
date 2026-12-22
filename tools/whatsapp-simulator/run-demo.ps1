<#
.SYNOPSIS
  Sunum demosu: temsilî bir vatandaşın WhatsApp konuşmasını baştan sona gönderir (Mock sağlayıcı). Cevaplar panelde,
  oluşan şikâyetin "WhatsApp konuşması" bölümünde görünür.

.DESCRIPTION
  Yerelde ve Render'daki demoda çalışır; her çalıştırma farklı bir sahte numara kullanır. Render'ın ücretsiz planında servisler
  15 dakika sonra uyur: betik önce /health/ready hazır olana kadar bekler.

.EXAMPLE
  ./tools/whatsapp-simulator/run-demo.ps1 -AppSecret local-dev-app-secret
  ./tools/whatsapp-simulator/run-demo.ps1 -BaseUrl https://<api-adresi>.onrender.com -AppSecret $env:WhatsApp__AppSecret -StepDelaySeconds 4
#>
[CmdletBinding()]
param(
    [string] $BaseUrl = 'http://localhost:5180',
    [string] $AppSecret = $env:WhatsApp__AppSecret,
    [string] $Description = 'Okul yolundaki kaldırım çökmüş, çocuklar yola inmek zorunda kalıyor. (Temsilî demo)',
    [int] $StepDelaySeconds = 2
)

$ErrorActionPreference = 'Stop'
$BaseUrl = $BaseUrl.TrimEnd('/')

Write-Host "Servis hazırlanıyor: $BaseUrl"
$deadline = (Get-Date).AddMinutes(3)
while ($true) {
    try {
        if ((Invoke-WebRequest "$BaseUrl/health/ready" -UseBasicParsing -TimeoutSec 60).StatusCode -eq 200) { break }
    }
    catch {
        if ((Get-Date) -gt $deadline) { throw "Servis 3 dakikada hazır olmadı: $($_.Exception.Message)" }
    }
    Start-Sleep -Seconds 3
}

$from = '90555' + (Get-Random -Minimum 1000000 -Maximum 9999999)
$common = @{ BaseUrl = $BaseUrl; AppSecret = $AppSecret; From = $from }
$send = Join-Path $PSScriptRoot 'send-webhook.ps1'
$steps = @(
    @{ Label = 'Vatandaş selam verir'; Args = @{ Type = 'text'; Text = 'merhaba' } }
    @{ Label = 'Kategori seçer: 1 (Yol ve kaldırım)'; Args = @{ Type = 'text'; Text = '1' } }
    @{ Label = 'Sorunu anlatır'; Args = @{ Type = 'text'; Text = $Description } }
    @{ Label = 'Konum paylaşır'; Args = @{ Type = 'location'; Latitude = 40.4103; Longitude = 26.6709 } }
    @{ Label = 'Fotoğraf gönderir'; Args = @{ Type = 'image'; MediaId = 'demo-photo' } }
    @{ Label = 'Özeti onaylar; aynı onay iki kez iletilir (mükerrer kayıt oluşmamalı)'; Args = @{ Type = 'text'; Text = '1'; Repeat = 2 } }
)
foreach ($step in $steps) {
    Write-Host "> $($step.Label)" -ForegroundColor Cyan
    $arguments = $step.Args
    & $send @common @arguments
    Start-Sleep -Seconds $StepDelaySeconds
}

Write-Host "Tamamlandı. Panelde şikâyet listesinin en üstünde yeni kayıt görünmelidir (vatandaş: ...$($from.Substring($from.Length - 4)))." -ForegroundColor Green
