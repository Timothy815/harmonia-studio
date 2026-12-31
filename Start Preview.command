#!/bin/zsh
set -eu
cd "${0:A:h}"
print 'Open http://127.0.0.1:8731/ in your browser once the server starts.'
print 'Press Control-C in this window to stop the preview.'
exec python3 -m http.server 8731 --bind 127.0.0.1 --directory site
