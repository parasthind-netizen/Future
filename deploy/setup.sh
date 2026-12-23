#!/usr/bin/env bash
# One-time setup of a fresh Amazon Linux 2023 server for automatic deploys. Safe to run again.
# From your computer, with the key GitHub Actions will deploy with (its public half):
#   ssh -i <key>.pem ec2-user@<server> "DEPLOY_PUBLIC_KEY='ssh-ed25519 AAAA… github-actions-deploy' bash -s" < deploy/setup.sh
# Then put the site's settings in ~/future/.env (see .env.example) and deploy once:
#   bash ~/future/deploy/deploy.sh <full commit sha>
set -euo pipefail
REPO=https://github.com/parasthind-netizen/Future.git

sudo dnf install -y -q git nodejs24 fontconfig dejavu-sans-fonts
[[ -d ~/future/.git ]] || git clone --quiet "$REPO" ~/future

# Accounts, settings and pictures live outside the code, so deploys never touch them.
mkdir -p ~/future-data
chmod 700 ~/future-data

sudo install -m 644 ~/future/deploy/future.service /etc/systemd/system/future.service
sudo systemctl daemon-reload
sudo systemctl enable --quiet future

# The key GitHub Actions deploys with may run the deploy script and nothing else.
if [[ -n "${DEPLOY_PUBLIC_KEY:-}" ]] && ! grep -qF "$DEPLOY_PUBLIC_KEY" ~/.ssh/authorized_keys; then
  echo "restrict,command=\"bash $HOME/future/deploy/deploy.sh\" $DEPLOY_PUBLIC_KEY" >>~/.ssh/authorized_keys
fi
echo "Server ready."
