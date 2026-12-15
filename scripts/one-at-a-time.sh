# shellcheck shell=bash
# From vereinssoftware (2026-11-27), playbook template since 2026-12-13.
# One run at a time, for scripts that share fixed Docker names, where a second
# run's cleanup would tear down the first one's containers mid-test (two e2e
# gates from two sessions, 2026-11-27).
#   source scripts/one-at-a-time.sh
#   one_at_a_time e2e        # waits while another run holds "e2e", then holds it
#   one_at_a_time_release    # when done, e.g. in the EXIT trap
# The lock is a directory in the repository's git directory, so every checkout
# and worktree of it shares one; outside git it is in $TMPDIR. A lock whose
# process is gone is taken over.
#   ONE_AT_A_TIME_TIMEOUT  seconds to wait before giving up (default 2700)
#   ONE_AT_A_TIME_POLL     seconds between checks (default 5)

one_at_a_time() {
  local name=$1 root
  root=$(git rev-parse --path-format=absolute --git-common-dir 2>/dev/null) || root=${TMPDIR:-/tmp}
  ONE_AT_A_TIME_DIR="$root/one-at-a-time-$name"
  local timeout=${ONE_AT_A_TIME_TIMEOUT:-2700} poll=${ONE_AT_A_TIME_POLL:-5}
  local start=$SECONDS said=-1 owner pid
  # mkdir either creates the directory or fails: only one run gets it
  while ! mkdir "$ONE_AT_A_TIME_DIR" 2>/dev/null; do
    owner=$(cat "$ONE_AT_A_TIME_DIR/owner" 2>/dev/null || true)
    pid=${owner%% *}
    if [[ -n $pid ]] && ! kill -0 "$pid" 2>/dev/null; then
      echo "── $name: the run that held the lock (pid $pid) is gone; taking over" >&2
      rm -rf "$ONE_AT_A_TIME_DIR"
      continue
    fi
    if ((SECONDS - start >= timeout)); then
      echo "── $name: gave up after ${timeout}s; still running: ${owner:-unknown}" >&2
      echo "   If that run doesn't exist any more: rm -rf '$ONE_AT_A_TIME_DIR'" >&2
      return 1
    fi
    if (((SECONDS - start) / 60 != said)); then
      said=$(((SECONDS - start) / 60))
      echo "── $name: waiting for another run to finish (pid, start, folder): ${owner:-just starting}" >&2
    fi
    sleep "$poll"
  done
  echo "$$ $(date '+%H:%M:%S') $PWD" >"$ONE_AT_A_TIME_DIR/owner"
}

one_at_a_time_release() {
  if [[ -n ${ONE_AT_A_TIME_DIR-} ]]; then rm -rf "$ONE_AT_A_TIME_DIR"; fi
  ONE_AT_A_TIME_DIR=
}
