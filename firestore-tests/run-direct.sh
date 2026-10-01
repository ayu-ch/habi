#!/usr/bin/env bash
# Run the rules tests by starting the Firestore emulator JAR directly.
# Same tests as `npm test`, but skips the Firebase CLI's file watcher —
# useful when the machine is out of inotify watchers (Metro/VS Code use many).
# Needs Java 21+ on PATH and the JAR (`firebase setup:emulators:firestore`).
set -euo pipefail
cd "$(dirname "$0")"
JAR=$(ls ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar | sort -V | tail -1)
java -jar "$JAR" --host 127.0.0.1 --port 8085 > emulator.log 2>&1 &
EMU=$!
trap 'kill $EMU 2>/dev/null || true' EXIT
for _ in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8085 && break; sleep 1; done
FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 node --test rules.test.js
