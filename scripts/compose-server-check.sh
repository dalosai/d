#!/usr/bin/env bash
# Render docker-compose.yml + docker-compose.server.yml and start a local stub
# in place of cryptoarm.server. Does not build or pull the product image.
set -euo pipefail
cd "$(dirname "$0")/.."

unset CRYPTOARM_SERVER_URL MANAGEMENT_TOKEN || true
stub_image="${CRYPTOARM_SERVER_IMAGE:-cryptoarm-server-stub:ci}"
export CRYPTOARM_SERVER_IMAGE="$stub_image"

tmp="$(mktemp -d)"
export CRYPTOARM_CERT_STORAGE="$tmp/cert_storage"
export CRYPTOARM_CERTS_DIR="$tmp/certs"
mkdir -p "$CRYPTOARM_CERT_STORAGE" "$CRYPTOARM_CERTS_DIR"

merged=(docker compose -f docker-compose.yml -f docker-compose.server.yml)

cleanup() {
  "${merged[@]}" down --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

echo "Building stub image ${stub_image}"
docker build -t "$stub_image" -f scripts/cryptoarm-server-stub.Dockerfile scripts

echo "Rendering merged compose config"
"${merged[@]}" config
"${merged[@]}" config --format json >"$tmp/merged.json"
python3 - "$tmp/merged.json" <<'PY'
import json, os, sys

cfg = json.load(open(sys.argv[1]))
server = cfg["services"]["cryptoarm.server"]
api = cfg["services"]["api"]

def env_map(raw):
    if isinstance(raw, dict):
        return {key: "" if value is None else str(value) for key, value in raw.items()}
    mapped = {}
    for item in raw or []:
        key, _, value = str(item).partition("=")
        mapped[key] = value
    return mapped

server_env = env_map(server.get("environment"))
api_env = env_map(api.get("environment"))
server_url = api_env.get("CRYPTOARM_SERVER_URL", "")
management_url = server_env.get("MANAGEMENT_URL", "")
print(f"CRYPTOARM_SERVER_URL={server_url}")
print(f"MANAGEMENT_URL={management_url}")
if server_url != "http://cryptoarm.server:3037":
    raise SystemExit("CRYPTOARM_SERVER_URL is not http://cryptoarm.server:3037")
if management_url != "http://api:3000":
    raise SystemExit("MANAGEMENT_URL is not http://api:3000")
if server.get("build"):
    raise SystemExit("cryptoarm.server must not have a build section")
if server.get("pull_policy") != "never":
    raise SystemExit("cryptoarm.server pull_policy must stay never")
if server.get("image") != os.environ["CRYPTOARM_SERVER_IMAGE"]:
    raise SystemExit(f"unexpected image: {server.get('image')}")
token = server_env.get("MANAGEMENT_TOKEN", "")
if token != api_env.get("MANAGEMENT_TOKEN", "") or len(token) < 16:
    raise SystemExit("MANAGEMENT_TOKEN must be shared and at least 16 characters")
networks = server.get("networks") or {}
if isinstance(networks, dict):
    network_names = list(networks)
else:
    network_names = list(networks)
if "internal" not in network_names:
    raise SystemExit("cryptoarm.server must join network internal")
ports = server.get("ports") or []
published = {str(item.get("published")) for item in ports if isinstance(item, dict)}
if "3037" not in published:
    raise SystemExit("cryptoarm.server must publish port 3037")
PY

docker compose -f docker-compose.yml config --format json >"$tmp/base.json"
python3 - "$tmp/base.json" <<'PY'
import json, sys

cfg = json.load(open(sys.argv[1]))
if "cryptoarm.server" in cfg["services"]:
    raise SystemExit("base compose must not define cryptoarm.server")
api_env = cfg["services"]["api"].get("environment") or {}
if isinstance(api_env, dict):
    url = api_env.get("CRYPTOARM_SERVER_URL") or ""
else:
    url = ""
if url:
    raise SystemExit("base compose must not hardcode CRYPTOARM_SERVER_URL")
dockerfile = (cfg["services"]["api"].get("build") or {}).get("dockerfile")
if dockerfile != "apps/api/Dockerfile":
    raise SystemExit(f"unexpected api dockerfile: {dockerfile}")
PY

python3 - <<'PY'
from pathlib import Path

text = Path(".github/workflows/ci.yml").read_text()
job = None
seen = set()
hits = []
for number, line in enumerate(text.splitlines(), 1):
    if (
        line.startswith("  ")
        and not line.startswith("   ")
        and line.endswith(":")
        and not line.startswith("  -")
    ):
        job = line.strip()[:-1]
        seen.add(job)
    if job == "docker-smoke" and "docker-compose.server.yml" in line:
        hits.append(f"{number}:{line.strip()}")
if "docker-smoke" not in seen:
    raise SystemExit("docker-smoke job is missing")
if hits:
    raise SystemExit(
        "docker-smoke job references docker-compose.server.yml:\n" + "\n".join(hits)
    )
PY

echo "Starting stub cryptoarm.server"
"${merged[@]}" up -d --no-build cryptoarm.server
cid="$("${merged[@]}" ps -q cryptoarm.server)"
if [[ -z "$cid" ]]; then
  echo "stub container did not start" >&2
  exit 1
fi

ready=0
for _ in $(seq 1 30); do
  if curl -sf "http://127.0.0.1:3037/" | grep -q ok; then
    ready=1
    break
  fi
  sleep 0.5
done
if [[ "$ready" != 1 ]]; then
  echo "stub did not serve http://127.0.0.1:3037/" >&2
  docker logs "$cid" >&2 || true
  exit 1
fi

docker inspect -f '{{range .Config.Env}}{{println .}}{{end}}' "$cid" | grep -F 'MANAGEMENT_URL=http://api:3000'
echo "compose server check ok"
