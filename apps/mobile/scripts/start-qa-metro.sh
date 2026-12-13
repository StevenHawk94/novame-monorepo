#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."

qa_config=scripts/.env.qa.local
if [[ ! -r "$qa_config" ]]; then
  echo "Missing apps/mobile/$qa_config. Restore the local QA settings before starting Metro." >&2
  exit 1
fi
set -a
source "$qa_config"
set +a
if [[ "${EXPO_PUBLIC_API_URL:-}" != 'https://burrow-api-qa.vercel.app' ||
      "${EXPO_PUBLIC_SUPABASE_URL:-}" != 'https://gutuvsmuyxspgeaqgajh.supabase.co' ||
      -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ||
      "${EXPO_PUBLIC_BURROW_SHOP_USE_CANDIDATE:-}" != '1' ]]; then
  echo "Check QA API, Supabase and candidate catalog settings in apps/mobile/$qa_config." >&2
  exit 1
fi
if command -v ipconfig >/dev/null; then
  lan_ip=$(ipconfig getifaddr en0 2>/dev/null || true)
  if [[ -n "$lan_ip" ]]; then echo "Wi-Fi Metro address: $lan_ip:8081"; fi
fi
if lsof -nP -iTCP:8081 -sTCP:LISTEN; then
  status=$(curl --noproxy '*' -fsi --max-time 2 http://127.0.0.1:8081/status | tr -d '\r' || true)
  if grep -iFxq "X-React-Native-Project-Root: $PWD" <<< "$status" && grep -Fxq 'packager-status:running' <<< "$status"; then
    echo "Metro is already running for this project on 8081. To restart with fresh QA settings, press Ctrl+C in its terminal first."
    exit 0
  fi
  echo "Port 8081 is in use. Check the listening process before starting QA Metro." >&2
  exit 1
fi

unset EXPO_NO_DOTENV EXPO_NO_CLIENT_ENV_VARS
export NODE_ENV=development BURROW_METRO_EXPLICIT_ENV=1
echo "Starting independent QA Metro on LAN port 8081 ($EXPO_PUBLIC_API_URL)."
exec pnpm exec expo start --lan --port 8081 --clear
