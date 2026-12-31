#!/bin/bash
# One trained network -> model file with its own offset, and its numbers on opened data only.  tools/candidate.sh runs/x.pt name    (files go to tmp/cand, several may run at once)
set -e; cd "$(dirname "$0")/.."; mkdir -p tmp/cand; C=tmp/cand/$2; P=.venv/bin/python; export ICON_LINE=$C-line.json
$P train/export.py "$1" $C-0.bin 0 > /dev/null; node tools/offset.mjs $C-0.bin > $C-offset.txt; O=$(sed -n 's/^CHOSEN \([0-9.]*\):.*/\1/p' $C-offset.txt); $P train/export.py "$1" $C.bin "$O"; $P train/record.py "$1" > $C-made.json
grep -E "^offset 0:|together|CHOSEN" $C-offset.txt; node tools/icon-test.mjs $C.bin val $C-icons.json | grep -E "GATE|98 actions|only when"
node tools/policy.mjs $C.bin $C-policy.json > $C-policy.txt; grep -A4 "both together" $C-policy.txt; grep "drawing alone" $C-policy.txt
