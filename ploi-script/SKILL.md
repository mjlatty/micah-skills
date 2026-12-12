---
name: ploi-script
description: Use when the user asks for a Ploi script, or when a change on a Ploi-managed server needs root — anything under /etc such as the Caddyfile, nginx, PHP-FPM pools, systemd units, or sudoers. Also use the moment you're about to tell the user to "edit X on the server", "add this to the Caddyfile", or "run this as root". Writes a guarded, idempotent shell script for the user to paste into Ploi (Server → Scripts) and run themselves, after checking the live server read-only over SSH and dry-running every text edit against the real file. Claude never runs the script.
---

# Ploi script

The user runs root changes on Ploi servers by pasting a script into **Ploi → Server → Scripts**.
You write the script and check it; **the user runs it**. You never run it, and you never write to the
server: no `sudo`, no `tee` into `/etc`, no `systemctl reload`, not even to "just test". Your SSH
access is for reading.

A server usually hosts several sites that share one Caddyfile (or nginx), one PHP-FPM per version,
and one Redis. A script that breaks the shared config takes down every site on the box, so the
rules below are not optional.

Don't hand over "edit `/etc/caddy/Caddyfile` and change X". A hand edit has no backup, no
validation, and no undo. Write the script instead.

## 1. Find out the server first

Before writing anything:

1. **Read the project's deploy doc** (`docs/deploy.md` or similar; grep for `ploi`, `Caddyfile`,
   `pool.d`). Take from it the host, the deploy user, the web server, which sites share the server,
   each site's directory and FPM pool, and how the doc says root changes are made. Server facts live
   there, not in this skill. If there is no deploy doc, ask for the host. Don't guess it.
2. **Check the live state read-only** as the deploy user (`ssh ploi@<host> '…'`). The deploy doc
   describes what was intended; the server shows what is actually there. Check:
   - the files the script will touch (`cat`, `ls -l`), and any `*.bak-*` left by earlier runs
   - the exact opening line of the site's block. It can list several hosts
     (`a.com, www.a.com {`), and your `sed` range must match it as written
   - which services exist: `systemctl list-units --type=service --no-legend 'php*-fpm*' 'caddy*' 'nginx*'`
   - binary names on this box (`command -v php-fpm8.4 caddy nginx`), since the PHP version is in
     the name
   - `sudo -n -l` shows what the deploy user may already run without a password. If the change is
     only an FPM reload that's on that list, you may not need a root script at all.

   The deploy user can read `/etc/caddy` and `/etc/php/*/fpm/pool.d`, but not
   `/var/log/php*-fpm.log` or TLS keys. So as the deploy user, `caddy validate` and `php-fpm8.4 -t`
   fail with "permission denied" no matter what the config says. `caddy adapt` does work, and is
   your syntax check in the dry run (step 4). The real validation happens inside the script, as root.

## 2. Say which user it runs as

Ploi runs a script as the user picked in the script's settings. That is not root by default.

- The first line of your reply is `Run as: root` (or `Run as: ploi`).
- The script's header comment says the same: `# Run as: root (Ploi -> Server -> Scripts, script user: root)`.
- A script that needs root starts with this line, before anything else runs:

  ```bash
  [ "$(id -u)" -eq 0 ] || { echo "Run this as root (Ploi script user: root)" >&2; exit 1; }
  ```

  This guard exists because a script once ran as `ploi`, failed halfway with "Permission denied",
  and left the change half done.

## 3. Make it safe on a shared server

Every script:

- **`set -euo pipefail`** right after the root check.
- **Is idempotent.** A second run changes nothing, says so, and still runs the final site check.
  Build the new version of each file in a temp file and `cmp -s` it against the live one; skip the
  file if they match. Check the end state, not "nothing changed": a `sed` whose pattern matched
  nothing also changes nothing. Before declaring "already done", assert that the site's block exists
  and contains the new value, and exit non-zero if it doesn't.
- **Edits only the one site's block.** Scope text edits with a range from the site's opening line to
  the first closing brace at column 0:
  `sed '/^example\.com {/,/^}/ s#old#new#'`. This works because nested braces are indented. Confirm
  that in the live file. Never edit with a file-wide `s///g`, and never regenerate a shared file
  from a template.
- **Backs up before changing**: `cp -p <file> <file>.bak-$(date +%Y%m%d%H%M%S)`. Make the backup
  only when something changes, so re-runs don't pile up backups. Make sure the backup's name can't
  match an include glob: `pool.d/*.conf` skips `x.conf.bak-…`, but nginx's `sites-enabled/*`
  loads everything. When unsure, back up to `/root/ploi-backups/`.
- **Writes through a temp file** (`mktemp`), then `install -m <mode>` it into place.
- **Validates before reloading**:

  | Changed | Validate | Reload |
  |---|---|---|
  | Caddyfile | `caddy validate --config "$TMP" --adapter caddyfile` (before installing) | `systemctl reload caddy` |
  | PHP-FPM pool | `php-fpm8.4 -t` (it only tests installed files, so install, test, and on failure put back the backup or remove the new file, then exit) | `systemctl reload php8.4-fpm` |
  | nginx | `nginx -t` (same install, test, restore pattern) | `systemctl reload nginx` |
  | sudoers | `visudo -cf "$TMP"` (before installing; mode `0440`; a broken file locks out sudo) | none |
  | systemd unit | `systemd-analyze verify "$DIR/<name>.service"` (the temp file needs the unit's suffix, so use `mktemp -d`) | `systemctl daemon-reload` |

- **Reloads, never restarts.** A restart drops in-flight requests for every site on the box. If
  the change only takes effect on a restart (a unit's `ExecStart`, a new PHP extension), leave the
  restart out of the script and tell the user it needs one.
- **Prints a `diff -u`** of every file it changes and the path of every backup.
- **Ends by checking the site itself**, bypassing DNS and the CDN:
  `curl -fsS -o /dev/null -w "<domain>/up -> %{http_code}\n" --resolve <domain>:443:127.0.0.1 https://<domain>/up`.
  If a change creates a socket, wait for it (`[ -S "$SOCK" ]` in a short loop) before pointing the
  web server at it.
- **Has undo steps in the header comment**: which backup to restore, which file to delete, what to
  validate, what to reload, and in what order.
- **Contains no secrets.** If it needs one, read it on the server from the site's `.env`
  (`grep -E '^KEY=' /home/ploi/<site>/.env | cut -d= -f2-`) and never echo it.

`references/orrin-fpm-pool.sh` is a complete example. It gives a site its own FPM pool and points
the site's Caddy block at it. Start from its shape.

## 4. Dry-run every text edit against the live file

Before handing the script over, run its exact `sed`/`awk` over SSH against the live file, piped to
`diff -u`, without writing anything:

```bash
ssh ploi@<host> 'sed "/^example\.com {/,/^}/ s#…#…#" /etc/caddy/Caddyfile | diff -u /etc/caddy/Caddyfile -'
```

For a Caddyfile, also check that the result parses: `… | caddy adapt --config /dev/stdin --adapter caddyfile >/dev/null && echo OK`.
For a file the script writes whole (a pool, a unit), diff its heredoc against the live file, or
against `/dev/null` if the file is new.

Show the user the diff. Only the intended lines may change. If anything else changes, or nothing
does when something should, fix the pattern and dry-run again. Don't hand over a script whose edit
you haven't seen land on the real file.

Also run `bash -n` and, if it's installed, `shellcheck` on the script locally.

## 5. Hand it over ready to paste

Reply in this order:

1. `Run as: root`
2. One sentence on what the script does.
3. The dry-run diff from step 4.
4. The whole script in **one** ```` ```bash ```` block, ready to paste, with no placeholders left
   to fill in.
5. One line on what to look for in Ploi's output, e.g. "Expect one changed line in the diff, a
   `Caddyfile backup:` path, and `example.com/up -> 200` last."

The chat block is the deliverable. If the change should be repeatable (a new site would need the
same thing, or it rebuilds state), also save it as `scripts/server/<site>-<change>.sh` in the repo
and mention it in the deploy doc where that piece of config is described. Don't make the user go
find the file.

## 6. Verify after the user runs it

When the user says they ran it, check over SSH as the deploy user, read-only:

- the files are what the script should have produced (`cat` them; `grep` the site's block)
- services are active (`systemctl is-active caddy php8.4-fpm`) and any new socket exists (`ls -l /run/php/`)
- the site returns 200: `curl -sS -o /dev/null -w '%{http_code}\n' --resolve <domain>:443:127.0.0.1 https://<domain>/up`,
  and once more through the public URL

Report each check and its result. If one fails, read what's readable (the files, service status,
the site's `storage/logs/laravel.log`), say what you found, and write a fix or the undo as a new
script. Don't improvise root commands in chat.

Then update the deploy doc's description of that config if it changed what the doc says.
