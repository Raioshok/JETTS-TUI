#!/bin/sh
# Hands a file or web address to Android, which picks the app for it.
[ $# -eq 1 ] || { echo "usage: open FILE-OR-ADDRESS" >&2; exit 2; }
case $1 in
    http://* | https://*) target=$1 ;;
    *) target=$(realpath -e -- "$1") || exit 1 ;;
esac
mkdir -p /opt/setup/open
request=$(mktemp /tmp/open.XXXXXX)
printf '%s' "$target" > "$request"
# Moved into place whole, so Android never reads half a path.
mv "$request" "/opt/setup/open/$(basename "$request")"
