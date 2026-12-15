#!/bin/sh
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$PATH"
if command -v python3.13 >/dev/null; then python3.13 launch_live.py; else python3 launch_live.py; fi
