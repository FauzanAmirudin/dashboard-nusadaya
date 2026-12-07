#!/usr/bin/env bash
# Pemeriksaan .env sebelum deploy. Tidak pernah mencetak nilai rahasia.
# Pemakaian: bash scripts/preflight-production.sh [path-ke-.env]
# Keluar dengan kode 1 jika ada masalah yang membuat API gagal berjalan / tidak aman.

ENV_FILE="${1:-.env}"
errors=0
warnings=0

fail() { echo "  [GAGAL] $1"; errors=$((errors + 1)); }
warn() { echo "  [PERINGATAN] $1"; warnings=$((warnings + 1)); }

if [ ! -f "$ENV_FILE" ]; then
    fail "File $ENV_FILE tidak ditemukan"
    exit 1
fi

# Ambil nilai tanpa meng-source file (nilai bisa berisi spasi atau tanda < >)
value_of() {
    grep -E "^[[:space:]]*$1=" "$ENV_FILE" | tail -n 1 | cut -d '=' -f2- |
        tr -d '\r' | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/"
}

check_secret() {
    local key="$1" min="$2" v
    v="$(value_of "$key")"
    case "$v" in
        "") fail "$key belum diisi" ;;
        your_secure_jwt_secret_key_minimum_32_characters | ganti_dengan_jwt_secret_acak_minimal_32_karakter | \
        super_secret_jwt_key_nusadaya_2026 | generate_random_64_character_hex_secret_here)
            fail "$key masih memakai nilai contoh (buat baru: openssl rand -hex 32)" ;;
        *) [ "${#v}" -ge "$min" ] || fail "$key minimal $min karakter (sekarang ${#v})" ;;
    esac
}

check_secret JWT_SECRET 32
check_secret OTP_HMAC_SECRET 32

resend="$(value_of RESEND_API_KEY)"
case "$resend" in
    "" | re_your_*) fail "RESEND_API_KEY belum diisi dengan API key yang valid (dibutuhkan untuk email OTP)" ;;
esac

frontend="$(value_of FRONTEND_URL)"
case "$frontend" in
    "") warn "FRONTEND_URL kosong; dipakai bawaan https://onedata-nusadaya.com" ;;
    *localhost* | *127.0.0.1*) warn "FRONTEND_URL menunjuk localhost; tautan cetak KHS/transkrip akan salah di server" ;;
esac

api_url="$(value_of NEXT_PUBLIC_API_URL)"
case "$api_url" in
    *localhost* | *127.0.0.1*) warn "NEXT_PUBLIC_API_URL menunjuk localhost; browser pengguna tidak akan menemukan API" ;;
esac

case "$(value_of POSTGRES_PASSWORD)" in
    "" | postgres | your_secure_database_password) warn "POSTGRES_PASSWORD masih bawaan" ;;
esac

# File .env di subfolder tidak lagi ikut masuk image Docker
base_dir="$(dirname "$ENV_FILE")"
for extra in "$base_dir/apps/api/.env" "$base_dir/apps/web/.env"; do
    [ -f "$extra" ] || continue
    missing=""
    for key in $(grep -E '^[A-Z_0-9]+=' "$extra" | cut -d '=' -f1); do
        grep -qE "^[[:space:]]*$key=" "$ENV_FILE" || missing="$missing $key"
    done
    [ -z "$missing" ] || warn "$extra berisi kunci yang tidak ada di $ENV_FILE:$missing (pindahkan bila dibutuhkan)"
done

echo "Pemeriksaan selesai: $errors gagal, $warnings peringatan."
[ "$errors" -eq 0 ]
