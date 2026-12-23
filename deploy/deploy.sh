#!/usr/bin/env bash
# Deploys one commit of main to this server. GitHub Actions runs it after the tests pass
# (.github/workflows/deploy.yml), over an SSH key the server lets run this script and nothing else.
# By hand, on the server:  bash ~/future/deploy/deploy.sh <full commit sha>
#
# All the work is in functions and the last line ends with exit: bash has read the whole
# file before git checkout replaces it.

APP="$HOME/future"

main() {
  set -euo pipefail
  local sha="${1:-${SSH_ORIGINAL_COMMAND:-}}"
  if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
    echo "Give the full commit to deploy." >&2
    return 2
  fi
  cd "$APP"
  exec 9>"$HOME/.future-deploy.lock"
  flock 9 # one deploy at a time

  git fetch --quiet origin main
  if ! git merge-base --is-ancestor "$sha" origin/main; then
    echo "$sha is not on main." >&2
    return 1
  fi
  local previous
  previous=$(git rev-parse HEAD)

  if release "$sha" && healthy; then
    echo "Deployed $sha"
    return 0
  fi
  echo "The new version did not start, so the site goes back to $previous." >&2
  sudo journalctl -u future -n 40 --no-pager >&2 || true
  if release "$previous" && healthy; then
    echo "Back on $previous." >&2
  else
    echo "The previous version did not start either: see journalctl -u future." >&2
  fi
  return 1
}

# Puts a commit in place, installs packages when package-lock.json changed, updates the service
# when deploy/future.service changed, and restarts the site.
release() {
  git checkout --quiet --force "$1" || return 1
  local want
  want=$(sha256sum package-lock.json | cut -d' ' -f1)
  if [[ "$(cat node_modules/.lock-sha256 2>/dev/null)" != "$want" ]]; then
    npm ci --omit=dev --no-audit --no-fund --no-update-notifier --loglevel=error || return 1
    echo "$want" >node_modules/.lock-sha256
  fi
  if ! cmp -s deploy/future.service /etc/systemd/system/future.service; then
    sudo install -m 644 deploy/future.service /etc/systemd/system/future.service && sudo systemctl daemon-reload || return 1
  fi
  sudo systemctl restart future
}

# Waits up to 30 seconds for the site to answer on the port set in .env.
healthy() {
  local port
  port=$(sed -n 's/^PORT=\([0-9][0-9]*\).*/\1/p' .env | tail -1)
  for _ in $(seq 1 30); do
    sleep 1
    curl -fsS -o /dev/null "http://127.0.0.1:${port:-3000}/healthz" && return 0
  done
  return 1
}

main "$@"; exit
