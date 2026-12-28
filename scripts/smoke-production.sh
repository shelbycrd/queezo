#!/usr/bin/env bash
# Public gateway smoke checks. The optional curl config is for private staging (CA, connect-to).
set -euo pipefail
domain=${1:?Usage: scripts/smoke-production.sh DOMAIN [CURL_CONFIG]}
if [[ ! $domain =~ ^[a-z0-9][a-z0-9.-]*[a-z0-9]$ ]]; then
    printf '%s\n' 'Supply the gateway hostname without a scheme, path, or port.' >&2
    exit 2
fi
curl_args=(--silent --show-error --max-time 10 --noproxy '*')
if [[ ${2:-} ]]; then curl_args+=(--config "$2"); fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
probe() {
    local expected=$1 url=$2 code
    code=$(curl "${curl_args[@]}" --dump-header "$work/headers" --output "$work/body" --write-out '%{http_code}' --url "$url")
    if [[ $code != "$expected" ]]; then
        printf 'Expected %s for %s, received %s\n' "$expected" "$url" "$code" >&2
        exit 1
    fi
}
origin="https://$domain"
probe 308 "http://$domain/"
grep -qiF "Location: $origin/" "$work/headers"
probe 200 "$origin/"
grep -qi '^strict-transport-security: max-age=' "$work/headers"
grep -qi '^content-type: text/html' "$work/headers"
for path in api/ready api/gwa/ready; do
    probe 200 "$origin/$path"
    python3 -c 'import json,sys; assert json.load(open(sys.argv[1])) == {"status": "ready"}' "$work/body"
done
probe 401 "$origin/api/auth/me"
grep -qi '^cache-control: .*no-store' "$work/headers"
probe 404 "$origin/openapi.json"
probe 404 "$origin/gwa/openapi.json"
probe 404 "$origin/.well-known/queezo-smoke-unknown"
printf 'HTTPS gateway, both APIs, access controls and missing association paths passed for %s\n' "$domain"
