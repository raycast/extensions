#!/bin/bash
# Installs the VPN helper. The extension runs this as root through macOS's administrator prompt:
#   install.sh <user> [proton-wireguard.conf]
# Copies the helper and Homebrew's wg and wireguard-go into the root-owned $DIR (a passwordless sudo
# rule must never run anything the user can modify), keeps the config's [Interface] (the key)
# readable by root only, and lets <user> run the helper without a password.
set -euo pipefail
USER_NAME=${1:-}
[[ $USER_NAME =~ ^[a-z_][a-z0-9_.-]*$ ]] || { echo "invalid user name" >&2; exit 2; }
SRC=$(cd "$(dirname "$0")" && pwd)
DIR=/usr/local/libexec/protonvpn
KEY=/etc/protonvpn/interface.conf

install -d -m 755 -o root -g wheel /usr/local/libexec "$DIR"
for tool in wg wireguard-go; do
  bin=""
  for prefix in /opt/homebrew /usr/local; do [[ -x $prefix/bin/$tool ]] && { bin=$prefix/bin/$tool; break; }; done
  [[ -n $bin ]] || { echo "$tool not found: install wireguard-tools with Homebrew" >&2; exit 4; }
  install -m 755 -o root -g wheel "$(readlink -f "$bin")" "$DIR/$tool"
done
install -m 755 -o root -g wheel "$SRC/protonvpn-wg" "$DIR/protonvpn-wg"

install -d -m 700 -o root -g wheel /etc/protonvpn
if [[ -n "${2:-}" ]]; then
  awk '/^\[Peer\]/ {exit} {print}' "$2" > "$KEY.new"
  grep -q '^PrivateKey' "$KEY.new" || { rm -f "$KEY.new"; echo "no PrivateKey in the config" >&2; exit 5; }
  chmod 600 "$KEY.new" && mv "$KEY.new" "$KEY"
fi
# Earlier versions kept the key for wg-quick.
[[ -f $KEY || ! -f /etc/wireguard/proton-interface.conf ]] || mv /etc/wireguard/proton-interface.conf "$KEY"
rm -f /etc/wireguard/proton.conf /etc/wireguard/proton-interface.conf "$DIR/bash" "$DIR/wg-quick"
[[ -f $KEY ]] || { echo "no key installed" >&2; exit 5; }

RULE=/etc/sudoers.d/protonvpn-raycast
echo "$USER_NAME ALL=(root) NOPASSWD: $DIR/protonvpn-wg" > "$RULE.tmp"
visudo -cf "$RULE.tmp" >/dev/null || { rm -f "$RULE.tmp"; echo "invalid sudoers rule" >&2; exit 6; }
chmod 440 "$RULE.tmp" && mv "$RULE.tmp" "$RULE"
rm -f /etc/sudoers.d/protonvpn
