#!/bin/sh
# re-copy app/ from the private source, commit, push
set -e
SRC=~/apikey-p2p
cd ~/keyfloor-demo
rsync -a --delete --exclude='e2e/' --exclude='tests/' --exclude='gate.sh' --exclude='deno.json' --exclude='*.py' --exclude='node_modules' --exclude='__pycache__' --exclude='.pytest_cache' \
  --exclude='.git/' --exclude='README.md' --exclude='sync.sh' --exclude='ui/' --exclude='tour-*/' --exclude='.nojekyll' "$SRC/app/" ./
touch .nojekyll
SHA=$(git -C "$SRC" rev-parse --short HEAD)
# bust Pages' 10-min cache (max-age=600): index.html's css/js AND every relative module specifier
# (static + dynamic import) carry ?v=SHA, so a stale module from the last deploy can never mix in
# (01.12: Pro tabs showed «Скоро» / a blank body). rsync recopies every stamped file each run.
sed -i '' -E "s/\.(css|js)\"/.\1?v=$SHA\"/" index.html
/usr/bin/find js -name '*.js' -exec sed -i '' -E "s#((from|import)[[:space:]]*\(?[[:space:]]*[\"'\`])(\.{1,2}/[^\"'\`]*\.js)([\"'\`])#\1\3?v=$SHA\4#g" {} +
git add -A
git diff --cached --quiet && { echo "no changes"; exit 0; }
git commit -q -m "sync from apikey-p2p $SHA

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
git push -q origin main
