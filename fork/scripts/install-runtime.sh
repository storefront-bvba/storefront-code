#!/bin/bash
# Install a Storefront Code runtime archive on this Linux host and switch the T3 background
# service to it, keeping all data (see fork/GOAL.md, "No data loss, no fresh start").
#
#   fork/scripts/install-runtime.sh build/linux-cli/t3-<version>-linux-x64.tar.gz
#
# T3 only trusts runtimes it downloads and checks itself (SHA256SUMS), and it removes anything else
# it finds in <T3 home>/runtime/versions. So this script hands the archive to T3's own installer:
# 0. Stops if the new runtime refuses /etc/t3code/policy.json (a server refuses to start on one).
# 1. Serves the archive and its SHA256SUMS as a release on 127.0.0.1 (T3CODE_RELEASE_BASE_URL).
# 2. Waits until no thread has an active run (a restart would cut it off), and again after the
#    backup, which takes minutes on a large database.
# 3. Backs up the databases (SQLite online backup, consistent while the server runs), the small
#    config files, secrets/ (signing keys: without them every device pairs again) and attachments/
#    to <T3 home>/backups/<timestamp>-before-<version>.
# 4. Runs the new `t3 service install`: it downloads and verifies the runtime from that local
#    release, then the running launcher snapshots SQLite, starts the new runtime as a trial and
#    rolls back if it does not come up.
# 5. Links `t3` on PATH to the new runtime and checks the result.
# Optional environment, for a host that is never quiet:
#   AGREED_THREADS="<thread id> ..."  threads whose work, with their subagents', may be running at the
#                                     switch, because they agreed to it; T3 continues them afterwards.
#   HOLD_FILE=<file>                  backs up at once, then does not switch while this file exists.
#   RESTORE_BACKUP=<T3 home>/backups/<...>  goes back: with the archive of the version that made that
#                                     backup, puts its database back first, since an older version
#                                     cannot read a newer one. Does not wait, and everything after the
#                                     backup leaves T3; the current database is set aside, not deleted.
#   NOTIFY_THREAD=<thread id>         thread that gets the result as a message, so its agent can check.
# The previous runtime stays installed for rollback. This session may run inside the service:
# start it detached (systemd-run) when an agent runs it. Log: <T3 home>/backups/install-runtime.log
set -euo pipefail

ARCHIVE=$(realpath "$1")
T3_HOME="${T3CODE_HOME:-$HOME/.t3}"
LOG="$T3_HOME/backups/install-runtime.log"
mkdir -p "$T3_HOME/backups"
log() { printf '%s %s\n' "$(date -Is)" "$*" | tee -a "$LOG"; }

exec 9>"$T3_HOME/backups/install-runtime.lock"
flock -n 9 || { log "another install-runtime is already running, stopping"; exit 1; }

file=$(basename "$ARCHIVE")
name=${file%.tar.gz}                         # t3-<version>-linux-x64
VERSION=${name#t3-}
VERSION=${VERSION%-linux-x64}
TARGET="$T3_HOME/runtime/versions/$VERSION"
log "== install $VERSION from $ARCHIVE"

work=$(mktemp -d)
server_pid=""
cleanup() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; rm -rf "$work"; }
trap cleanup EXIT

# The new CLI, unpacked outside T3 home, runs the install.
tar -xzf "$ARCHIVE" -C "$work"
CLI=$(echo "$work"/*/t3) # one folder: t3-<version>-linux-x64, since v0.1.18 t3-linux-x64
reported=$("$CLI" --version 2>&1 | tail -1)
log "new runtime reports: $reported"
case "$reported" in *"$VERSION"*) ;; *) log "version mismatch, stopping"; exit 1 ;; esac

POLICY=/etc/t3code/policy.json
if [ -e "$POLICY" ]; then
	log "checking $POLICY with the new runtime"
	"$CLI" policy check "$POLICY" 2>&1 | tee -a "$LOG" || { log "the new runtime refuses $POLICY, stopping"; exit 1; }
fi

# A local release laid out like GitHub's: <base>/v<version>/<file> and SHA256SUMS.
mkdir -p "$work/release/v$VERSION"
ln "$ARCHIVE" "$work/release/v$VERSION/$file" 2>/dev/null || cp "$ARCHIVE" "$work/release/v$VERSION/$file"
(cd "$work/release/v$VERSION" && sha256sum "$file" >SHA256SUMS)
port=$(python3 -I -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1])')
python3 -I -m http.server "$port" --bind 127.0.0.1 --directory "$work/release" >/dev/null 2>&1 &
server_pid=$!
sleep 1
curl -fsS -o /dev/null "http://127.0.0.1:$port/v$VERSION/SHA256SUMS" || { log "local release not reachable"; exit 1; }

DB="$T3_HOME/userdata/statev2.sqlite"
ACTIVE="'queued','preparing','starting','running','waiting'"
agreed=""
for id in ${AGREED_THREADS:-}; do
	case "$id" in *[!A-Za-z0-9:%._-]*) log "not a thread id: $id"; exit 1 ;; esac
	agreed="$agreed${agreed:+,}'$id'"
done
# Threads that hold the switch: all but the agreed ones and the subagent threads under them.
HOLDS="thread_id not in (select thread_id from orchestration_v2_projection_threads where thread_id in ($agreed)
	or json_extract(payload_json, '\$.lineage.rootThreadId') in ($agreed))"
# Runs, and the background agents, shells and Monitors that outlive their turn: a restart cuts them too.
active_runs() { sqlite3 "file:$DB?mode=ro" "select (select count(*) from orchestration_v2_projection_runs where status in ($ACTIVE) and $HOLDS)
	+ (select count(*) from orchestration_v2_projection_nodes where kind = 'subagent' and status in ('pending','starting','running','waiting') and $HOLDS)
	+ (select count(*) from orchestration_v2_projection_provider_threads where case when json_valid(payload_json)
		then json_array_length(payload_json, '\$.pendingBackgroundTasks') > 0 else 0 end and $HOLDS)" 2>/dev/null || echo err; }
wait_idle() { # seconds between looks
	local idle=0 n
	while [ "$idle" -lt 2 ]; do
		n=$(active_runs)
		if [ "$n" = 0 ]; then idle=$((idle + 1)); else idle=0; fi
		[ "$idle" -lt 2 ] && { [ "$n" = 0 ] || log "active runs and background work: $n, waiting"; sleep "$1"; }
	done
	return 0
}
FLAGS=()
if [ -n "${RESTORE_BACKUP:-}" ]; then
	RESTORE_BACKUP=$(realpath "$RESTORE_BACKUP")
	threads_before=$(sqlite3 "file:$RESTORE_BACKUP/statev2.sqlite?mode=ro" "select count(*) from orchestration_v2_projection_threads")
	ASIDE="$T3_HOME/backups/$(date +%Y-%m-%d-%H%M)-set-aside-for-$VERSION"
	log "going back to $RESTORE_BACKUP ($threads_before threads); the current database goes to $ASIDE"
	mkdir -m 700 "$ASIDE"
	[ -n "${SKIP_SERVICE:-}" ] || systemctl --user stop t3code.service
	mv "$DB"* "$ASIDE/"
	cp --reflink=auto "$RESTORE_BACKUP/statev2.sqlite" "$DB"
	FLAGS=(--allow-downgrade)
else
	[ -z "$agreed" ] || log "may run on through the switch: $agreed"
	if [ -z "${HOLD_FILE:-}" ]; then
		wait_idle 15
		log "no active runs"
	fi

	BACKUP="$T3_HOME/backups/$(date +%Y-%m-%d-%H%M)-before-$VERSION"
	mkdir -p "$BACKUP"
	chmod 700 "$BACKUP"
	for db in "$T3_HOME"/userdata/*.sqlite; do
		# server-owner.sqlite only marks which process owns the data; the server holds it exclusively.
		[ "$(basename "$db")" = server-owner.sqlite ] && continue
		# sqlite3's `.backup` copies 100 pages per step and restarts from page 1 on any live WAL write,
		# looping forever on multi-GB DBs; pages=-1 holds one WAL read snapshot and finishes in one pass.
		python3 -I -c '
import sqlite3, sys
src = sqlite3.connect(sys.argv[1], timeout=30.0)
dst = sqlite3.connect(sys.argv[2])
try:
    src.backup(dst, pages=-1)
finally:
    dst.close()
    src.close()
' "$db" "$BACKUP/$(basename "$db")"
	done
	sqlite3 "$BACKUP/statev2.sqlite" "pragma quick_check" | grep -qx ok || { log "backup check failed"; exit 1; }
	for f in settings.json keybindings.json environment-id anonymous-id server-runtime.json; do
		[ -e "$T3_HOME/userdata/$f" ] && cp -p "$T3_HOME/userdata/$f" "$BACKUP/"
	done
	cp -p "$T3_HOME/service.env" "$BACKUP/"
	# Short-lived DPoP proofs and Connect mint and health files are left out; reflinks keep it cheap.
	if [ -d "$T3_HOME/userdata/secrets" ]; then
		mkdir -m 700 "$BACKUP/secrets"
		find "$T3_HOME/userdata/secrets" -mindepth 1 -maxdepth 1 ! -name 'dpop-proof-*' ! -name 'cloud-mint-*' \
			! -name 'cloud-health-*' -exec cp -a --reflink=auto -t "$BACKUP/secrets" {} +
		key=server-signing-key.bin
		[ ! -e "$T3_HOME/userdata/secrets/$key" ] || [ -e "$BACKUP/secrets/$key" ] || { log "backup lacks $key"; exit 1; }
	fi
	[ -d "$T3_HOME/userdata/attachments" ] && cp -a --reflink=auto "$T3_HOME/userdata/attachments" "$BACKUP/"
	threads_before=$(sqlite3 "file:$DB?mode=ro" "select count(*) from orchestration_v2_projection_threads")
	log "backup in $BACKUP ($(du -sh "$BACKUP" | cut -f1)), threads: $threads_before"

	if [ -n "${HOLD_FILE:-}" ]; then
		log "holding the switch while $HOLD_FILE exists"
		while [ -e "$HOLD_FILE" ]; do sleep 1; done
		log "hold released"
	fi
	wait_idle 2
fi
[ -z "${SKIP_SERVICE:-}" ] || exit 0 # a trial of the steps above on another T3 home

log "switching the service"
T3CODE_RELEASE_BASE_URL="http://127.0.0.1:$port" "$CLI" service install "${FLAGS[@]}" 2>&1 | tee -a "$LOG"
[ -x "$TARGET/t3" ] || { log "runtime not installed in $TARGET"; exit 1; }
"$TARGET/t3" install 2>&1 | tee -a "$LOG" || true

ok=no
status=""
# The launcher gives migrations 30 minutes, then rolls back; a server that answers as the old version
# after the first minutes is that rollback.
for i in $(seq 1 420); do
	sleep 5
	status=$("$TARGET/t3" service status 2>&1 || true)
	if echo "$status" | grep -q "t3@$VERSION" && curl -fsS -o /dev/null http://127.0.0.1:3773/; then ok=yes; break; fi
	[ "$i" -lt 40 ] || ! curl -fsS -m 5 -o /dev/null http://127.0.0.1:3773/ || break
done
echo "$status" | tee -a "$LOG"
threads_after=$(sqlite3 "file:$DB?mode=ro" "select count(*) from orchestration_v2_projection_threads" 2>/dev/null || echo "?")
telemetry=no
for pid in $(pgrep -u "$(id -u)" -f 't3 serve'); do
	tr '\0' '\n' <"/proc/$pid/environ" 2>/dev/null | grep -qx 'T3CODE_TELEMETRY_ENABLED=false' && telemetry=yes
done
log "result: running new version=$ok, threads $threads_before -> $threads_after, telemetry opt-out in env=$telemetry"
notify-send "Storefront Code" "Server $VERSION: $( [ "$ok" = yes ] && echo actief || echo 'NIET actief, zie log'), threads $threads_before → $threads_after" 2>/dev/null || true
if [ -n "${NOTIFY_THREAD:-}" ]; then
	for _ in 1 2 3 4 5 6; do
		"$TARGET/t3" thread send "$NOTIFY_THREAD" "Automatic message from fork/scripts/install-runtime.sh, not from the user: the switch to $VERSION ended, running new version=$ok, threads $threads_before -> $threads_after. Do the checks after the restart now. Log: $LOG" \
			>>"$LOG" 2>&1 && break
		sleep 10
	done
fi
[ "$ok" = yes ]
