# BAÜN Game Jam: Azure'da sunucuyu açar, DuckDNS adreslerini yönlendirir, siteyi kurar.
# Çalıştırma: powershell -ExecutionPolicy Bypass -File .\deploy\azure-kur.ps1
param([string]$Grup = "baun-game-jam")
$ErrorActionPreference = "Continue"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
function Dur($m) { Write-Host "`n$m" -ForegroundColor Red; exit 1 }
function Baslik($m) { Write-Host "`n== $m" -ForegroundColor Cyan }
function Gizli($m) { (New-Object Net.NetworkCredential("", (Read-Host $m -AsSecureString))).Password }
function B64($s) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$s)) }

Baslik "Azure hesabı"
if (-not (Get-Command az -ErrorAction SilentlyContinue)) { Dur "Azure CLI kurulu değil. Şunu çalıştırın, sonra yeni bir PowerShell penceresi açın:`n  winget install --exact --id Microsoft.AzureCLI" }
$hesap = az account show -o json 2>$null | Out-String
if (-not $hesap.Trim()) {
  Write-Host "Tarayıcıda giriş penceresi açılacak."
  az login -o none
  $hesap = az account show -o json 2>$null | Out-String
  if (-not $hesap.Trim()) { Dur "Azure girişi tamamlanmadı." }
}
$hesap = $hesap | ConvertFrom-Json
Write-Host "Abonelik: $($hesap.name)"
if ((Read-Host "Kurulum bu abonelikte yapılsın mı? (e/h)") -ne "e") { Dur "Durduruldu. Hiçbir şey açılmadı." }
if ("$(az group exists -n $Grup)".Trim() -ne "false") { Dur "Azure'da '$Grup' adlı bir kaynak grubu zaten var ya da denetlenemedi. Hiçbir şey değiştirilmedi." }

# Sunucu kodu GitHub'dan alır; örnek veri için gereken paket düzeltmesi orada olmalı.
try { $paket = Invoke-RestMethod "https://raw.githubusercontent.com/zahidetorun/baun-game-jam/main/package.json" } catch { Dur "GitHub'a ulaşılamadı." }
if (-not $paket.dependencies.yazl) { Dur "Son değişiklikler GitHub'da yok. Önce 'git push origin main' çalıştırın, birkaç dakika sonra yeniden deneyin." }

Baslik "Bilgiler (yazdıklarınız yalnızca kendi sunucunuza ve DuckDNS'e gider)"
$site = (Read-Host "Site için DuckDNS adı (yalnızca ilk kısım, ör. baungamejam)").Trim().ToLower() -replace '\.duckdns\.org$', ''
$oyun = (Read-Host "Oyunlar için DuckDNS adı (ör. baunoyun)").Trim().ToLower() -replace '\.duckdns\.org$', ''
if ($site -notmatch '^[a-z0-9-]+$' -or $oyun -notmatch '^[a-z0-9-]+$' -or $site -eq $oyun) { Dur "İki farklı DuckDNS adı gerekli." }
$token = (Gizli "DuckDNS token (sayfanın üstünde yazar; yazarken görünmez)").Trim()
if ($token -notmatch '^[0-9a-fA-F-]{36}$') { Dur "DuckDNS token 36 karakter olmalı." }
$parola = Gizli "Örnek hesapların parolası (en az 10 karakter; siteye girerken kullanacaksınız)"
if ($parola.Length -lt 10) { Dur "Parola en az 10 karakter olmalı." }
if ($parola -cne (Gizli "Aynı parola, bir kez daha")) { Dur "Parolalar aynı değil." }
$gmail = (Read-Host "Siteden e-posta gönderecek Gmail adresi (sonra eklemek için boş bırakın)").Trim()
$smtp = ""; $kimden = "BAÜN Game Jam <jam@example.test>"
if ($gmail) {
  $sifre = (Gizli "Gmail uygulama şifresi (16 harf)") -replace '\s', ''
  if ($sifre.Length -ne 16) { Dur "Uygulama şifresi 16 harf olmalı; normal Gmail parolanız değil." }
  $smtp = "smtps://$([Uri]::EscapeDataString($gmail)):$([Uri]::EscapeDataString($sifre))@smtp.gmail.com:465"
  $kimden = "BAÜN Game Jam <$gmail>"
}

# Adların bu hesaba ait olduğu, para harcayan adımdan önce denenir.
$duck = "https://www.duckdns.org/update?domains=$site,$oyun&token=$token&ip="
try { $yanit = (Invoke-WebRequest -UseBasicParsing "${duck}127.0.0.1").Content } catch { $yanit = "" }
if ($yanit -is [byte[]]) { $yanit = [Text.Encoding]::ASCII.GetString($yanit) }
if ("$yanit".Trim() -notlike "OK*") { Dur "DuckDNS kabul etmedi. İki adın da bu hesapta kayıtlı ve token'ın doğru olduğuna bakın. Azure'da hiçbir şey açılmadı." }

# Sunucu ilk açılışta bunu root olarak çalıştırır. Günlük: /var/log/baun-kurulum.log
$betik = @'
#!/bin/bash
exec > /var/log/baun-kurulum.log 2>&1
set -eux
export HOME=/root
fallocate -l 4G /takas && chmod 600 /takas && mkswap /takas && swapon /takas && echo '/takas none swap sw 0 0' >> /etc/fstab
curl -fsSL --retry 5 https://get.docker.com | sh
apt-get install -y git
git clone https://github.com/zahidetorun/baun-game-jam /opt/baun-game-jam
cd /opt/baun-game-jam
set +x
coz() { echo "$1" | base64 -d; }
umask 077
cat > deploy/.env <<SON
DOMAIN=@@SITE@@.duckdns.org
GAME_DOMAIN=@@OYUN@@.duckdns.org
APP_SECRET=$(openssl rand -hex 32)
DB_PASSWORD=$(openssl rand -hex 24)
SMTP_URL='$(coz @@SMTP@@)'
MAIL_FROM='$(coz @@KIMDEN@@)'
GITHUB_TOKEN=
SON
SEED_PASSWORD="$(coz @@PAROLA@@)"; export SEED_PASSWORD
set -x
D="docker compose -f deploy/compose.yml --env-file deploy/.env"
$D build web
$D up -d
$D run --rm -T -e SEED_PASSWORD web npx tsx scripts/seed.ts
docker builder prune -af
echo KURULUM-TAMAM
'@
$betik = $betik.Replace('@@SITE@@', $site).Replace('@@OYUN@@', $oyun).Replace('@@SMTP@@', "'$(B64 $smtp)'").Replace('@@KIMDEN@@', "'$(B64 $kimden)'").Replace('@@PAROLA@@', "'$(B64 $parola)'").Replace("`r", "")
# Klasör adındaki Türkçe harfler az komutunda bozulmasın diye yalnızca dosya adı verilir.
$gecici = [IO.Path]::GetTempPath(); $ad = "baun-kurulum-$([Guid]::NewGuid()).sh"; $dosya = Join-Path $gecici $ad

Baslik "Sunucu açılıyor"
$izinli = @()
$atama = az policy assignment list -o json 2>$null | Out-String
if ($atama.Trim()) {
  foreach ($a in ($atama | ConvertFrom-Json)) {
    if ($a.parameters) { foreach ($p in $a.parameters.PSObject.Properties) { if ($p.Name -match 'allowed.*locations') { $izinli += $p.Value.value } } }
  }
}
$tercih = "polandcentral", "germanywestcentral", "italynorth", "austriaeast", "swedencentral", "francecentral", "spaincentral", "switzerlandnorth", "norwayeast", "westeurope", "northeurope", "denmarkeast", "uaenorth"
if ($izinli) {
  Write-Host "Aboneliğinizin izin verdiği bölgeler: $($izinli -join ', ')"
  $bolgeler = @($tercih | Where-Object { $izinli -contains $_ }) + @($izinli | Where-Object { $tercih -notcontains $_ })
} else { $bolgeler = $tercih }
# Hepsi 2 çekirdek, 4 GB bellek.
$boylar = @(
  @("Standard_B2als_v2", "Canonical:ubuntu-24_04-lts:server:latest"),
  @("Standard_B2pls_v2", "Canonical:ubuntu-24_04-lts:server-arm64:latest"),
  @("Standard_B2s", "Canonical:ubuntu-24_04-lts:server:latest"))
$ip = $null; $sonHata = ""
Push-Location $gecici
try {
  [IO.File]::WriteAllText($dosya, $betik, (New-Object Text.UTF8Encoding($false)))
  :ara foreach ($bolge in $bolgeler) {
    foreach ($boy in $boylar) {
      Write-Host "Deneniyor: $bolge, $($boy[0])"
      az group create -n $Grup -l $bolge -o none 2>$null
      if ($LASTEXITCODE -ne 0) { $sonHata = "$bolge bölgesinde kaynak grubu açılamadı."; break }
      $hata = [IO.Path]::GetTempFileName()
      $c = az vm create -g $Grup -n baun-game-jam -l $bolge --image $boy[1] --size $boy[0] --admin-username jam --generate-ssh-keys --public-ip-sku Standard --public-ip-address-allocation static --storage-sku StandardSSD_LRS --os-disk-size-gb 32 --custom-data $ad -o json 2>$hata | Out-String
      $kod = $LASTEXITCODE
      $metin = "$(Get-Content $hata -Raw)"; Remove-Item $hata
      if ($kod -eq 0 -and $c.Trim()) { $ip = ($c | ConvertFrom-Json).publicIpAddress; break ara }
      $sonHata = $metin
      # Yarım kalan parçalar ücret yazmasın diye, bu betiğin az önce açtığı grup silinir.
      az group delete -n $Grup --yes -o none 2>$null
      if ("$(az group exists -n $Grup)".Trim() -ne "false") { Dur "Yarım kalan '$Grup' grubu silinemedi. portal.azure.com > Resource groups içinden silin.`n$sonHata" }
      if ($metin -match 'RequestDisallowed') { Write-Host "  Bu bölgeye izin yok."; break }
      Write-Host "  Bu boy burada açılamadı."
    }
  }
} finally { Pop-Location; if (Test-Path $dosya) { Remove-Item $dosya } }
if (-not $ip) { Dur "Hiçbir bölgede sunucu açılamadı; geride kaynak kalmadı. Son hata:`n$sonHata" }
Write-Host "Sunucu açıldı: $ip" -ForegroundColor Green
az vm open-port -g $Grup -n baun-game-jam --port 80,443 --priority 900 -o none
if ($LASTEXITCODE -ne 0) { Dur "80 ve 443 numaralı bağlantı noktaları açılamadı. Sunucu çalışıyor; yukarıdaki hataya bakın." }

Baslik "DuckDNS yönlendiriliyor"
try { $yanit = (Invoke-WebRequest -UseBasicParsing "$duck$ip").Content } catch { $yanit = "" }
if ($yanit -is [byte[]]) { $yanit = [Text.Encoding]::ASCII.GetString($yanit) }
if ("$yanit".Trim() -notlike "OK*") { Write-Host "Olmadı. duckdns.org'da iki adresin IP alanına $ip yazıp 'update ip' düğmesine basın." -ForegroundColor Yellow } else { Write-Host "Tamam." }

Baslik "Site kuruluyor (pencereyi kapatmayın)"
$adres = "https://$site.duckdns.org"; $bitis = (Get-Date).AddMinutes(40); $hazir = $false
while ((Get-Date) -lt $bitis) {
  try { if ((Invoke-WebRequest -UseBasicParsing -TimeoutSec 15 "$adres/api/saglik").Content -match "calisiyor") { $hazir = $true; break } } catch { }
  Write-Host "." -NoNewline
  Start-Sleep -Seconds 20
}
if (-not $hazir) { Dur "Site 40 dakikada açılmadı. Kurulum günlüğü için:`n  ssh jam@$ip `"sudo tail -n 60 /var/log/baun-kurulum.log`"" }
Write-Host "`nSite yayında: $adres" -ForegroundColor Green
Write-Host "Giriş: yonetici@jam.test ve belirlediğiniz parola. Örnek veri bir iki dakika içinde görünür."
