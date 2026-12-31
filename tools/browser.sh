#!/bin/sh
# One browser job at a time on this machine (set BROWSER_LOCK to your own queue tool, or leave it empty).
if [ -n "$BROWSER_LOCK" ]; then exec "$BROWSER_LOCK" run button-namer "$@"; else exec "$@"; fi
