#!/bin/bash
# Docker içinde (mcr.microsoft.com/playwright, Ubuntu 24.04) cross-browser.yml'in adımları — bkz. run-in-docker.mjs.
# /src = repo (salt okunur), /work = kalıcı volume (node_modules burada kalır, sonraki çalıştırmalar hızlı).
# Kullanım: in-container.sh <firefox|webkit|chromium>... [-- takım...]
set -e
browsers=()
while [ $# -gt 0 ] && [ "$1" != "--" ]; do browsers+=("$1"); shift; done
[ "$1" = "--" ] && shift
suites=("$@")

mkdir -p /work
cd /src
# Repoda artık olmayan eski test dosyaları volume'de kalıp koşmasın.
rm -f /work/apps/playground/test/*.e2e.mjs
# Güncel kaynakları kopyala (Windows / macOS node_modules'u, .git ve derleme çıktıları hariç).
tar --exclude=node_modules --exclude=.git --exclude=apps/docs --exclude=dist -cf - . | (cd /work && tar -xf -)
cd /work
if [ ! -f node_modules/.hp-stamp ] || [ package-lock.json -nt node_modules/.hp-stamp ]; then
    echo "npm ci…"
    npm ci --no-audit --no-fund --loglevel=error
    touch node_modules/.hp-stamp
fi
echo "Derleniyor…"
{ npm run build:core && npm run build:react-native && npm run build:vue && npm run build:react; } >/tmp/build.log 2>&1 || { tail -40 /tmp/build.log; exit 1; }

npm run dev --workspace=apps/playground -- --port 5183 --strictPort >/tmp/playground.log 2>&1 &
for i in $(seq 1 60); do curl -sf -o /dev/null http://localhost:5183/ && break; sleep 1; done
curl -sf -o /dev/null http://localhost:5183/ || { echo "playground açılmadı"; cat /tmp/playground.log; exit 1; }

echo "████ ${browsers[*]} aynı anda, her biri ${HOPE_JOBS:-4} işçi (Linux, Ubuntu 24.04, ses aygıtı yok — GitHub Actions ile aynı) ████"
# Tarayıcılar paralel; canlı yalnızca takım satırları, sonunda her tarayıcının özeti sırayla.
pids=()
files=()
for b in "${browsers[@]}"; do
    : >"/tmp/$b.out"
    HOPE_TEST_PORT=5183 node apps/playground/test/run.mjs --browser "$b" --jobs "${HOPE_JOBS:-4}" --quiet "${suites[@]}" >"/tmp/$b.out" 2>&1 &
    pids+=($!)
    files+=("/tmp/$b.out")
done
# Hepsi bitince tail da durur.
(for p in "${pids[@]}"; do while kill -0 "$p" 2>/dev/null; do sleep 1; done; done) &
tail -q -n +1 -F --pid=$! "${files[@]}" 2>/dev/null | grep --line-buffered -E '^[✓✗] (chromium|firefox|webkit) ' || true
status=0
for p in "${pids[@]}"; do wait "$p" || status=1; done
for b in "${browsers[@]}"; do
    echo
    echo "████ $b ████"
    grep -vE '^[✓✗] (chromium|firefox|webkit) ' "/tmp/$b.out"
done
exit $status
