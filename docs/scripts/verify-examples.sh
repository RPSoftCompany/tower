#!/usr/bin/env bash
#
# Runs the examples of the documentation against disposable resources and
# checks their outcome. Needs Docker, curl and openssl. Creates only
# containers and a network with a unique name, removed at the end, also on
# failure; it never uses an existing Tower or database.
#
#   npm run verify-examples          (in docs/)
#
set -euo pipefail

docs="$(cd "$(dirname "$0")/.." && pwd)"
repo="$(cd "$docs/.." && pwd)"
prefix="tower-docs-verify-$$"
port="${TOWER_VERIFY_PORT:-3299}"
work="$(mktemp -d)"

cleanup() {
  [ -f "$work/compose.yaml" ] &&
    TOWER_MASTER_KEY=unused docker compose -p "$prefix-compose" -f "$work/compose.yaml" down -v >/dev/null 2>&1 || true
  docker rm -f "$prefix" "$prefix-mongo" >/dev/null 2>&1 || true
  docker network rm "$prefix" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

fail() {
  echo "FAILED: $*" >&2
  exit 1
}

# --- The README shows the same commands as the quick start -----------------

readme_block="$(awk '/<!-- quick-start:begin -->/{f=1;next} /<!-- quick-start:end -->/{f=0} f' "$repo/README.md" | sed '1{/^```/d}' | sed '${/^```/d}')"
if [ "$readme_block" != "$(cat "$docs/examples/quick-start.sh")" ]; then
  diff <(echo "$readme_block") "$docs/examples/quick-start.sh" >&2 || true
  fail "the quick start in README.md differs from docs/examples/quick-start.sh"
fi
echo "ok: README.md shows docs/examples/quick-start.sh"

# --- Quick start --------------------------------------------------------------

# The documented names, replaced by unique ones; each replacement must apply
script="$(cat "$docs/examples/quick-start.sh")"
replace() {
  local from="$1" to="$2"
  [[ "$script" == *"$from"* ]] || fail "the quick start no longer contains: $from"
  script="${script//"$from"/"$to"}"
}
replace 'tower-mongo' "$prefix-mongo"
replace 'docker network create tower' "docker network create $prefix"
replace '--network tower ' "--network $prefix "
replace '--name tower ' "--name $prefix "
replace 'docker logs tower' "docker logs $prefix"
replace '127.0.0.1:3000:3000' "127.0.0.1:$port:3000"

echo "Running the quick start (containers $prefix*, port $port)"
(cd "$work" && bash -euo pipefail -c "$script") > "$work/output.log" 2>&1 ||
  { cat "$work/output.log" >&2; fail "the quick start commands"; }

[ -s "$work/tower-master-key" ] || fail "no master key was written"
[ "$(stat -c %a "$work/tower-master-key")" = 600 ] || fail "the master key file is readable by others"

for _ in $(seq 1 90); do
  curl -sf "http://127.0.0.1:$port/health/ready" >/dev/null && break
  sleep 2
done
curl -sf "http://127.0.0.1:$port/health/ready" >/dev/null ||
  { docker logs "$prefix" >&2; fail "Tower did not become ready"; }
echo "ok: Tower is ready"

curl -sf -H 'Accept: text/html' "http://127.0.0.1:$port/login" | grep -q '<div id="q-app"\|<!DOCTYPE html>' ||
  fail "the sign-in page is not served"
echo "ok: the sign-in page is served"

# The generated password is used, never printed
password="$(docker logs "$prefix" 2>/dev/null | sed -n 's/^Tower created the user "admin" with the password: //p' | head -1)"
[ -n "$password" ] || fail "the password of admin was not printed at the first start"
echo "ok: the password of admin was printed once"

status="$(curl -s -o /dev/null -w '%{http_code}' -X POST \
  -H 'Content-Type: application/json' -H 'X-Requested-With: Tower' \
  --data "$(printf '{"username":"admin","password":"%s"}' "$password")" \
  "http://127.0.0.1:$port/members/login")"
[ "$status" = 200 ] || fail "signing in as admin answered $status"
echo "ok: signing in as admin with that password works"

# --- Docker Compose -----------------------------------------------------------

docker rm -f "$prefix" "$prefix-mongo" >/dev/null 2>&1 || true
compose="$(cat "$docs/examples/compose.yaml")"
[[ "$compose" == *'"127.0.0.1:3000:3000"'* ]] || fail "compose.yaml no longer publishes 127.0.0.1:3000"
echo "${compose//127.0.0.1:3000:3000/127.0.0.1:$port:3000}" > "$work/compose.yaml"

echo "Running compose.yaml (project $prefix-compose, port $port)"
# Without the master key, Compose refuses to start
if TOWER_MASTER_KEY= docker compose -p "$prefix-compose" -f "$work/compose.yaml" config >/dev/null 2>&1; then
  fail "compose.yaml starts without TOWER_MASTER_KEY"
fi
TOWER_MASTER_KEY="$(openssl rand -base64 32)" \
  docker compose -p "$prefix-compose" -f "$work/compose.yaml" up -d --wait --wait-timeout 240 \
  > "$work/compose.log" 2>&1 || { cat "$work/compose.log" >&2; fail "docker compose up"; }

for _ in $(seq 1 90); do
  curl -sf "http://127.0.0.1:$port/health/ready" >/dev/null && break
  sleep 2
done
curl -sf "http://127.0.0.1:$port/health/ready" >/dev/null ||
  { TOWER_MASTER_KEY=unused docker compose -p "$prefix-compose" -f "$work/compose.yaml" logs >&2; fail "Tower of compose.yaml did not become ready"; }
# Compose reads TOWER_MASTER_KEY for every command; logs do not use it
TOWER_MASTER_KEY=unused docker compose -p "$prefix-compose" -f "$work/compose.yaml" logs tower > "$work/tower.log" 2>&1
grep -q 'Tower created the user "admin" with the password: ' "$work/tower.log" ||
  fail "the password of admin was not printed by Tower of compose.yaml"
echo "ok: compose.yaml starts Tower, ready, with the password of admin in its log"

echo "All examples verified."
