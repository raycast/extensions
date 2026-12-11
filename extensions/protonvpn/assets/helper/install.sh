#!/bin/bash
# Installs the VPN helper. The extension runs this as root through macOS's administrator prompt:
#   install.sh <user> [proton-wireguard.conf]
# Copies the helper and Homebrew's wg and wireguard-go into the root-owned $DIR (a passwordless sudo
# rule must never run anything the user can modify), keeps the config's [Interface] (the key)
# readable by root only, and lets <user> run the helper without a password.
set -euo pipefail
USER_NAME=${1:-}
CONFIG=${2:-}
[[ $USER_NAME =~ ^[a-z_][a-z0-9_.-]*$ ]] || { echo "invalid user name" >&2; exit 2; }
SRC=$(cd "$(dirname "$0")" && pwd)
DIR=/usr/local/libexec/protonvpn
KEY=/etc/protonvpn/interface.conf

install -d -m 755 -o root -g wheel /usr/local/libexec "$DIR"
# sudo trusts the helper by path, so every folder on that path must be root's alone.
for dir in / /usr /usr/local /usr/local/libexec "$DIR"; do
  read -r owner mode <<<"$(stat -f '%u %Lp' "$dir")"
  [[ ! -L $dir && $owner == 0 && $(( 8#$mode & 8#022 )) == 0 ]] || { echo "$dir must be owned by root and writable only by root" >&2; exit 7; }
done
for tool in wg wireguard-go; do
  bin=""
  for prefix in /opt/homebrew /usr/local; do [[ -x $prefix/bin/$tool ]] && { bin=$prefix/bin/$tool; break; }; done
  [[ -n $bin ]] || { echo "$tool not found: install wireguard-tools with Homebrew" >&2; exit 4; }
  install -m 755 -o root -g wheel "$(readlink -f "$bin")" "$DIR/$tool"
done
install -m 755 -o root -g wheel "$SRC/protonvpn-wg" "$DIR/protonvpn-wg"

install -d -m 700 -o root -g wheel /etc/protonvpn
if [[ -n $CONFIG ]]; then
  # The helper feeds these values to root commands, so keep only strictly valid ones.
  val() { awk -v k="$1" '{ split($0, kv, /[ \t]*=/) } kv[1] == k { sub(/^[^=]*=[ \t]*/, ""); print; exit }' "$CONFIG" | tr -d ' \t\r'; }
  key=$(val PrivateKey) address=$(val Address) dns=$(val DNS)
  [[ $key =~ ^[A-Za-z0-9+/]{43}=$ ]] || { echo "the config has no valid PrivateKey" >&2; exit 5; }
  [[ $address =~ ^[0-9a-fA-F.:/]+(,[0-9a-fA-F.:/]+)*$ && $address == [0-9]* ]] || { echo "the config has no valid Address" >&2; exit 5; }
  [[ $dns =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}(,[0-9a-fA-F.:]+)*$ ]] || { echo "the config has no valid DNS" >&2; exit 5; }
  printf '[Interface]\nPrivateKey = %s\nAddress = %s\nDNS = %s\n' "$key" "$address" "$dns" > "$KEY.new"
  chmod 600 "$KEY.new" && mv "$KEY.new" "$KEY"
fi
[[ -f $KEY ]] || { echo "no key installed" >&2; exit 5; }

RULE=/etc/sudoers.d/protonvpn-raycast
echo "$USER_NAME ALL=(root) NOPASSWD: $DIR/protonvpn-wg" > "$RULE.tmp"
visudo -cf "$RULE.tmp" >/dev/null || { rm -f "$RULE.tmp"; echo "invalid sudoers rule" >&2; exit 6; }
chmod 440 "$RULE.tmp" && mv "$RULE.tmp" "$RULE"
rm -f /etc/sudoers.d/protonvpn
