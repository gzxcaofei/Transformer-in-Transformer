#!/bin/sh
# Create the private environment once, then run the syntax service.
#
# pip failures have to stop the bootstrap: a failed install must not leave a
# ready marker behind, or the next start skips the install and dies at import.
# POSIX sh has no pipefail, so the pip exit code travels in a file.
set -u
cd "$(dirname "$0")"
ENV_DIR="${DIALECTIC_VENV:-$HOME/.dsh-dialectic/venv}"
PY="$ENV_DIR/bin/python"
READY="$ENV_DIR/.requirements-ready"
STATUS="$ENV_DIR/.pip-status"
export PYTHONIOENCODING=utf-8

fail() {
  echo "@@p 0 failed $1"
  echo "$1"
  exit 1
}

find_base_python() {
  if [ -n "${DIALECTIC_PYTHON:-}" ] && [ -x "$DIALECTIC_PYTHON" ]; then printf '%s\n' "$DIALECTIC_PYTHON"; return; fi
  if command -v python3 >/dev/null 2>&1; then printf '%s\n' "$(command -v python3)"; return; fi
  if command -v python >/dev/null 2>&1; then printf '%s\n' "$(command -v python)"; return; fi
  return 1
}

if [ ! -x "$PY" ] || [ ! -f "$READY" ]; then
  echo '@@p 3 check checking Python'
  BASE="$(find_base_python)" || fail NO_PYTHON
  echo "@@p 3 check Python $("$BASE" -c 'import sys; print(sys.version.split()[0])' 2>/dev/null || echo unknown)"
  [ -x "$PY" ] || { echo '@@p 8 venv creating virtual environment'; "$BASE" -m venv "$ENV_DIR" || fail VENV; }
  mkdir -p "$ENV_DIR/tmp"
  export TMPDIR="$ENV_DIR/tmp"
  echo '@@p 12 pip upgrading pip'
  "$PY" -m pip install --disable-pip-version-check --upgrade pip >/dev/null 2>&1 || fail PIP_UPGRADE
  echo '@@p 15 install installing dependencies (torch may take minutes)'
  rm -f "$STATUS"
  count=0
  { "$PY" -m pip install --disable-pip-version-check -r requirements.txt 2>&1; echo "exit=$?" > "$STATUS"; } | while IFS= read -r line; do
    printf '%s\n' "$line"
    case "$line" in
      *Collecting*|*Downloading*)
        count=$((count + 1))
        percent=$((15 + count * 3))
        [ "$percent" -gt 80 ] && percent=80
        echo "@@p $percent install downloading dependency"
        ;;
    esac
  done
  code="$(sed -n 's/^exit=//p' "$STATUS" 2>/dev/null || true)"
  [ "${code:-1}" = "0" ] || fail "INSTALL exit ${code:-1}"
  touch "$READY"
fi
echo '@@p 85 server starting local syntax service'
exec "$PY" srl_server.py
