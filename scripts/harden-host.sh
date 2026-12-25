#!/usr/bin/env bash
# Prepare a VPS for hosting other people's apps with Kovalio. Run as root on the server,
# after Docker is installed. Safe to run again; `--undo` removes what it added.
#
#   sudo bash scripts/harden-host.sh
#
# 1. App containers and the edge can no longer reach the cloud provider's metadata
#    service (169.254.169.254), which hands out credentials to whoever asks. Only HTTP
#    is dropped, because some providers serve DNS on the same address.
# 2. SSH accepts keys only, once a key is installed. Containers can reach the host's
#    SSH port, so a guessable password is a way out of a container.
# 3. Security updates install themselves (Debian/Ubuntu).
#
# It does not configure a firewall: Docker publishes ports past ufw. Use the provider's
# firewall and allow only 22, 80 and 443 (plus the mail ports if you host mail).
set -euo pipefail

UNIT=/etc/systemd/system/kovalio-metadata-guard.service
GUARD=/usr/local/sbin/kovalio-metadata-guard
SSHD=/etc/ssh/sshd_config.d/00-kovalio.conf

[ "$(id -u)" = 0 ] || { echo "Run this as root." >&2; exit 1; }

reload_ssh() { systemctl reload ssh 2>/dev/null || systemctl reload sshd; }

if [ "${1:-}" = "--undo" ]; then
  [ -x "$GUARD" ] && "$GUARD" remove
  systemctl disable --now kovalio-metadata-guard.service 2>/dev/null || true
  rm -f "$UNIT" "$GUARD"
  if [ -f "$SSHD" ]; then rm -f "$SSHD"; reload_ssh; fi
  systemctl daemon-reload
  echo "Removed. Automatic security updates were left on."
  exit 0
fi

command -v iptables >/dev/null || { echo "iptables is required (Docker uses it too)." >&2; exit 1; }

cat > "$GUARD" <<'GUARD_SCRIPT'
#!/bin/sh
# Installed by Kovalio's scripts/harden-host.sh.
rules() {
  # Containers on bridge networks. Docker evaluates DOCKER-USER first and never flushes it.
  iptables -w "$1" DOCKER-USER -d 169.254.169.254 -p tcp --dport 80 -j DROP
}
host_rules() {
  # Host-network containers such as the edge, whose workers are not root.
  iptables -w "$1" OUTPUT -d 169.254.169.254 -p tcp --dport 80 -m owner ! --uid-owner 0 -j DROP
}
case "${1:-apply}" in
  remove) rules -D 2>/dev/null; host_rules -D 2>/dev/null; exit 0 ;;
  apply)
    iptables -w -N DOCKER-USER 2>/dev/null
    rules -C 2>/dev/null || rules -I || exit 1
    host_rules -C 2>/dev/null || host_rules -I || exit 1 ;;
esac
GUARD_SCRIPT
chmod 755 "$GUARD"

cat > "$UNIT" <<UNIT_FILE
[Unit]
Description=Keep app containers away from the cloud metadata service
After=network-online.target docker.service
Wants=network-online.target
PartOf=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$GUARD apply

[Install]
WantedBy=multi-user.target docker.service
UNIT_FILE
systemctl daemon-reload
systemctl enable kovalio-metadata-guard.service >/dev/null 2>&1
systemctl restart kovalio-metadata-guard.service
echo "ok   metadata service blocked for containers"

# Never lock anyone out: some login must already have a key.
if find /root/.ssh /home/*/.ssh -name authorized_keys -size +0 2>/dev/null | grep -q .; then
  mkdir -p "$(dirname "$SSHD")"
  printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\n' > "$SSHD"
  if sshd -t; then
    reload_ssh
    if sshd -T 2>/dev/null | grep -qi '^passwordauthentication no'; then
      echo "ok   SSH accepts keys only"
    else
      echo "WARN sshd_config overrides $SSHD; set 'PasswordAuthentication no' there" >&2
    fi
  else
    rm -f "$SSHD"
    echo "WARN sshd rejected the change; SSH left as it was" >&2
  fi
else
  echo "SKIP SSH: no authorized_keys found. Install your key, then run this again." >&2
fi

if command -v apt-get >/dev/null; then
  if dpkg -s unattended-upgrades >/dev/null 2>&1 || apt-get install -y -qq unattended-upgrades >/dev/null 2>&1; then
    printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
    echo "ok   automatic security updates"
  else
    echo "WARN could not install unattended-upgrades" >&2
  fi
fi
