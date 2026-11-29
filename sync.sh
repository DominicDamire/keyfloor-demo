#!/bin/sh
# re-copy app/ from the private source, commit, push
set -e
SRC=~/apikey-p2p
cd ~/keyfloor-demo
rsync -a --delete --exclude='e2e/' --exclude='tests/' --exclude='gate.sh' --exclude='deno.json' --exclude='*.py' --exclude='node_modules' --exclude='__pycache__' --exclude='.pytest_cache' \
  --exclude='.git/' --exclude='README.md' --exclude='sync.sh' --exclude='.nojekyll' "$SRC/app/" ./
touch .nojekyll
SHA=$(git -C "$SRC" rev-parse --short HEAD)
# ponytail: bust Pages 10-min cache on top-level css/js; lazy screen modules can still lag up to 10 min
sed -i '' -E "s/\.(css|js)\"/.\1?v=$SHA\"/" index.html
git add -A
git diff --cached --quiet && { echo "no changes"; exit 0; }
git commit -q -m "sync from apikey-p2p $SHA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q origin main
