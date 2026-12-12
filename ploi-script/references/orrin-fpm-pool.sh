#!/usr/bin/env bash
# Run as: root (Ploi -> Server -> Scripts, script user: root)
#
# Gives orrin.app its own PHP-FPM pool and points its Caddy block at it.
# Safe to re-run: a second run changes nothing and only re-checks the site.
#
# Why: orrin.app shared the default [www] pool, which allows one worker
# (zz-www-ondemand.conf) and kills requests after 30s. A Claude call through
# /api/v1/llm/messages can take longer than that, and while it waits every
# other orrin.app request queues behind it. This pool allows 4 workers and 90s,
# above the proxy's own 60s timeout (LLM_PROXY_TIMEOUT).
#
# Undo:
#   1. cp <the Caddyfile.bak-* this prints> /etc/caddy/Caddyfile
#      caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
#      systemctl reload caddy
#   2. Restore the orrin.conf.bak-* this prints, or if none was printed:
#      rm /etc/php/8.4/fpm/pool.d/orrin.conf
#      php-fpm8.4 -t && systemctl reload php8.4-fpm
#   Do step 1 first, so Caddy stops using the socket before the pool goes.
[ "$(id -u)" -eq 0 ] || { echo "Run this as root (Ploi script user: root)" >&2; exit 1; }
set -euo pipefail

DOMAIN=orrin.app
POOL=/etc/php/8.4/fpm/pool.d/orrin.conf
SOCK=/run/php/php8.4-fpm-orrin.sock
CADDYFILE=/etc/caddy/Caddyfile
STAMP=$(date +%Y%m%d%H%M%S)

# --- PHP-FPM pool -----------------------------------------------------------

TMP_POOL=$(mktemp)
cat > "$TMP_POOL" <<'CONF'
[orrin]
user = ploi
group = ploi
listen = /run/php/php8.4-fpm-orrin.sock
listen.owner = www-data
listen.group = www-data
listen.mode = 0660
; ondemand: the box is short on memory, so idle workers go away.
pm = ondemand
pm.max_children = 4
pm.process_idle_timeout = 30s
; Above LLM_PROXY_TIMEOUT (60s), so the app times out and logs first.
request_terminate_timeout = 90
request_slowlog_timeout = 10s
slowlog = /var/log/php8.4-fpm-orrin-slow.log
CONF

if [ -f "$POOL" ] && cmp -s "$POOL" "$TMP_POOL"; then
    echo "Pool $POOL already up to date."
    rm -f "$TMP_POOL"
else
    POOL_BACKUP=
    if [ -f "$POOL" ]; then
        # .conf.bak-* does not match pool.d/*.conf, so FPM won't load it.
        POOL_BACKUP="$POOL.bak-$STAMP"
        cp -p "$POOL" "$POOL_BACKUP"
    fi
    diff -u "${POOL_BACKUP:-/dev/null}" "$TMP_POOL" || true
    install -m 0644 "$TMP_POOL" "$POOL"
    rm -f "$TMP_POOL"
    # php-fpm -t only tests what is installed, so test in place and roll back
    # on failure. Nothing has been reloaded yet, so live traffic is untouched.
    if ! php-fpm8.4 -t; then
        if [ -n "$POOL_BACKUP" ]; then cp -p "$POOL_BACKUP" "$POOL"; else rm -f "$POOL"; fi
        echo "php-fpm8.4 -t failed; put the old pool config back. Nothing was reloaded." >&2
        exit 1
    fi
    systemctl reload php8.4-fpm
    if [ -n "$POOL_BACKUP" ]; then echo "Pool backup: $POOL_BACKUP"; fi
fi

for _ in $(seq 1 20); do
    [ -S "$SOCK" ] && break
    sleep 0.5
done
[ -S "$SOCK" ] || { echo "FPM socket $SOCK did not appear" >&2; exit 1; }

# --- Caddy ------------------------------------------------------------------

grep -q '^orrin\.app {' "$CADDYFILE" || { echo "No 'orrin.app {' block in $CADDYFILE" >&2; exit 1; }

TMP=$(mktemp)
# Only the orrin.app block: from its opening line to the first closing brace
# at column 0. Other sites in this file share the default socket.
sed '/^orrin\.app {/,/^}/ s#unix//run/php/php8\.4-fpm\.sock#unix//run/php/php8.4-fpm-orrin.sock#' "$CADDYFILE" > "$TMP"

# Check the end state, not just "nothing changed": a sed that matched nothing
# also changes nothing.
sed -n '/^orrin\.app {/,/^}/p' "$TMP" | grep -q 'unix//run/php/php8\.4-fpm-orrin\.sock' \
    || { echo "orrin.app block does not point at $SOCK after the edit" >&2; rm -f "$TMP"; exit 1; }

if cmp -s "$CADDYFILE" "$TMP"; then
    echo "Caddyfile already points $DOMAIN at the orrin pool."
    rm -f "$TMP"
else
    BACKUP="$CADDYFILE.bak-$STAMP"
    cp -p "$CADDYFILE" "$BACKUP"
    diff -u "$CADDYFILE" "$TMP" || true
    caddy validate --config "$TMP" --adapter caddyfile
    install -m 0644 "$TMP" "$CADDYFILE"
    rm -f "$TMP"
    systemctl reload caddy
    echo "Caddyfile backup: $BACKUP"
fi

# --- Check the site ---------------------------------------------------------

curl -fsS -o /dev/null -w "$DOMAIN/up -> %{http_code}\n" --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/up"
