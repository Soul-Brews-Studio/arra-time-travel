# time-travel: Memory > Time for arra Studio.  `just` lists the recipes.
# ORACLE_DB_PATH: the database the routes read (read-only); default ~/.arra-oracle-v2/oracle.db.
plugins := env_var_or_default("ARRA_PLUGINS", env_var("HOME") + "/.arra/plugins")

default:
    @just --list

# syntax-check every page module and the server files
check:
    for f in *.mjs; do node --check "$f" || exit 1; done; bun build --no-bundle index.ts tt-*.ts --outdir /tmp/time-travel-check >/dev/null && echo "ok: $(ls *.mjs | wc -l | tr -d ' ') modules, server files parse"

# the day rollup, the day page, titles, dates, keys, and "the day list never reads content"
test:
    bun test

# time both routes on a real database (read-only): bun scripts/bench.ts
bench:
    bun scripts/bench.ts

# copy this checkout into arra's plugin folder (a no-op when it already is that folder)
install:
    #!/usr/bin/env bash
    set -euo pipefail
    dest="{{plugins}}/time-travel"
    if [ "$(cd "$dest" 2>/dev/null && pwd -P)" = "$(pwd -P)" ]; then echo "already installed here: $dest"; exit 0; fi
    mkdir -p "$dest"
    rsync -a --exclude .git --exclude node_modules --exclude tests --exclude scripts ./ "$dest/"
    echo "installed: $dest (arra picks it up without a restart)"

# bump the CalVer version (yy.m.d-alpha.HMM) in plugin.json and package.json; `just calver --check` only prints
calver *ARGS:
    bun scripts/calver.ts {{ARGS}}
