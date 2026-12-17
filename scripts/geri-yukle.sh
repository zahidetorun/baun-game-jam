#!/usr/bin/env bash
# Yedeği BOŞ bir veritabanına ve boş bir klasöre açar: DATABASE_URL=… STORAGE_DIR=… scripts/geri-yukle.sh yedek.tar.gz
set -euo pipefail
: "${DATABASE_URL:?}" ; STORAGE_DIR="${STORAGE_DIR:?}" ; FILE="${1:?Yedek dosyasını yazın.}"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
tar -C "$TMP" -xzf "$FILE"; (cd "$TMP" && sha256sum --check --quiet ozet.sha256)
[ "$(psql "$DATABASE_URL" -tAc "select count(*) from information_schema.tables where table_schema='public'")" = 0 ] || { echo "Hedef veritabanı boş değil; vazgeçildi." >&2; exit 1; }
[ -z "$(ls -A "$STORAGE_DIR" 2>/dev/null)" ] || { echo "Hedef klasör boş değil; vazgeçildi." >&2; exit 1; }
pg_restore --no-owner --exit-on-error --dbname="$DATABASE_URL" "$TMP/veritabani.dump"
mkdir -p "$STORAGE_DIR"; tar -C "$STORAGE_DIR" -xf "$TMP/dosyalar.tar"
echo "Geri yüklendi."
