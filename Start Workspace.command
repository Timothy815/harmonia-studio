#!/bin/zsh
set -eu
cd "${0:A:h}"
if command -v node >/dev/null; then
  node scripts/runtime.mjs
else
  /opt/homebrew/bin/node scripts/runtime.mjs
fi
print 'Open http://127.0.0.1:8732/?workspace in your browser once the server starts.'
print 'Press Control-C in this window to stop the server.'
exec python3 -m http.server 8732 --bind 127.0.0.1 --directory site
