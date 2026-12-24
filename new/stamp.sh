#!/bin/sh
# run before every push: open apps compare this to know there's a new version
cd "$(dirname "$0")"
F="app.js classes.js config.js dice.js look.js sound.js style.css index.html"
V=$(cat $F | sha256sum | cut -c1-10)
printf "export const V = '%s', FILES = ['version.js', %s];\n" "$V" "$(for f in $F; do printf "'%s', " $f; done | sed 's/, $//')" > version.js
