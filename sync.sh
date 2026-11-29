#!/bin/sh
# re-copy app/ from the private source, commit, push
set -e
SRC=~/apikey-p2p
cd ~/keyfloor-demo
rsync -a --delete --exclude='e2e/' --exclude='tests/' --exclude='gate.sh' --exclude='deno.json' --exclude='*.py' --exclude='node_modules' --exclude='__pycache__' --exclude='.pytest_cache' \
  --exclude='.git/' --exclude='README.md' --exclude='sync.sh' --exclude='.nojekyll' "$SRC/app/" ./
touch .nojekyll
SHA=$(git -C "$SRC" rev-parse --short HEAD)
git add -A
git diff --cached --quiet && { echo "no changes"; exit 0; }
git commit -q -m "sync from apikey-p2p $SHA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q origin main
