#!/usr/bin/env bash
# Tetap ada untuk kebiasaan lama: sama dengan `bash scripts/e2e/run.sh crm`
exec bash "$(dirname "$0")/run.sh" crm "$@"
