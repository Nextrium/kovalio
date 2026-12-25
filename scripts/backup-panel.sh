#!/usr/bin/env bash
# Kovalio fork: back up or restore the panel itself (accounts, projects, encrypted values,
# keys, certificates). Customer data is covered by the backup policies in the dashboard.
#
#   sudo bash scripts/backup-panel.sh backup  <folder> <passphrase-file>
#   sudo bash scripts/backup-panel.sh restore <file>   <passphrase-file>
#
# The file holds every secret of the installation, so it is always encrypted. Copy it to
# another machine, and keep the passphrase somewhere other than this server.
set -euo pipefail
umask 077

die() { echo "backup-panel: $*" >&2; exit 1; }

action="${1:-}" target="${2:-}" passfile="${3:-}"
[[ "$action" == backup || "$action" == restore ]] || die "usage: backup-panel.sh backup <folder> <passphrase-file> | restore <file> <passphrase-file>"
[[ $EUID -eq 0 ]] || die "run as root"
[[ -n "$target" ]] || die "missing path"
[[ -s "$passfile" ]] || die "passphrase file is missing or empty"

home="${KOVALIO_COMPOSE_DIR:-}"
if [[ -z "$home" ]]; then
  for dir in "$HOME/.kovalio/compose" "$HOME/.kovalio-dev/compose"; do
    [[ -f "$dir/.env" ]] && { home="$dir"; break; }
  done
fi
[[ -n "$home" && -f "$home/docker-compose.yml" ]] || die "no Kovalio installation found; set KOVALIO_COMPOSE_DIR"

compose() { (cd "$home" && docker compose -f docker-compose.yml "$@"); }
crypt() { openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$passfile" "$@"; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

if [[ "$action" == backup ]]; then
  mkdir -p "$target"
  compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" "$POSTGRES_DB"' > "$work/panel.dump"
  [[ -s "$work/panel.dump" ]] || die "the database dump is empty"
  cp "$home/.env" "$work/env"
  [[ -d "$home/host-ssh" ]] && cp -a "$home/host-ssh" "$work/host-ssh"
  [[ -d /etc/letsencrypt ]] && cp -a /etc/letsencrypt "$work/letsencrypt"
  out="$target/kovalio-panel-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.enc"
  tar -czf - -C "$work" . | crypt -salt -out "$out.partial"
  crypt -d -in "$out.partial" | tar -tzf - >/dev/null || die "the written file could not be read back"
  mv "$out.partial" "$out"
  echo "$out"
  exit 0
fi

[[ -f "$target" ]] || die "no such file: $target"
crypt -d -in "$target" 2>/dev/null | tar -xzf - -C "$work" 2>/dev/null || die "wrong passphrase or damaged file; nothing was changed"
[[ -s "$work/panel.dump" && -s "$work/env" ]] || die "not a panel backup; nothing was changed"

# Load into a side database first: a restore that fails must leave the panel as it was.
compose exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -c "DROP DATABASE IF EXISTS panel_restore" -c "CREATE DATABASE panel_restore"'
compose exec -T postgres sh -c 'pg_restore --exit-on-error --no-owner -U "$POSTGRES_USER" -d panel_restore' < "$work/panel.dump" \
  || die "the database could not be loaded; nothing was changed"

# The secrets decrypt the values in the database, so the two must come from one backup.
# The new server keeps its own database password, address and versions.
cp "$home/.env" "$home/.env.before-restore"
for key in BETTER_AUTH_SECRET INTERNAL_TOKEN; do
  value="$(grep -m1 "^$key=" "$work/env" || true)"
  [[ -n "$value" ]] || continue
  grep -v "^$key=" "$home/.env" > "$work/env.new" || true
  printf '%s\n' "$value" >> "$work/env.new"
  cat "$work/env.new" > "$home/.env"
done

compose stop api dashboard
compose exec -T postgres sh -c 'psql -q -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -c "DROP DATABASE \"$POSTGRES_DB\" WITH (FORCE)" -c "ALTER DATABASE panel_restore RENAME TO \"$POSTGRES_DB\""'
[[ -d "$work/letsencrypt" ]] && mkdir -p /etc/letsencrypt && cp -a "$work/letsencrypt/." /etc/letsencrypt/
compose up -d --no-build
echo "Restored. The previous settings are in $home/.env.before-restore"
