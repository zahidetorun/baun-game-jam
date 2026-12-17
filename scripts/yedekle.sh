#!/usr/bin/env bash
# Veritabanı ve yüklenen dosyaları tek arşivde yedekler: DATABASE_URL=… STORAGE_DIR=… scripts/yedekle.sh [klasör]
set -euo pipefail
: "${DATABASE_URL:?}" ; STORAGE_DIR="${STORAGE_DIR:-./storage}" ; OUT="${1:-./yedek}"
mkdir -p "$OUT"; TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
NAME="jam-$(date +%Y%m%d-%H%M%S).tar.gz"
# Önce veritabanı: sonradan yüklenen dosya fazladan kalır ama kaydı olan hiçbir dosya eksik olmaz.
pg_dump --format=custom --no-owner --file="$TMP/veritabani.dump" "$DATABASE_URL"
mkdir -p "$STORAGE_DIR"; tar -C "$STORAGE_DIR" -cf "$TMP/dosyalar.tar" .
(cd "$TMP" && sha256sum veritabani.dump dosyalar.tar > ozet.sha256)
umask 077; tar -C "$TMP" -czf "$OUT/$NAME" veritabani.dump dosyalar.tar ozet.sha256
find "$OUT" -name 'jam-*.tar.gz' -mtime +30 -delete
echo "$OUT/$NAME"
