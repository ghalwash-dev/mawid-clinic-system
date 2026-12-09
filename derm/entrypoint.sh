#!/bin/sh
# Start the app, with B2 replication when a replica is configured.
# Free-tier care:
#  - the replica is only ever written by a process that restored successfully,
#    so a failed restore can never overwrite good backups with an empty DB;
#  - if restore fails we still serve, just without replication.
if [ -n "$REPLICA_BUCKET" ]; then
  echo "litestream: restoring $DB_PATH if replica exists"
  if litestream restore -if-replica-exists -config /app/litestream.yml "$DB_PATH"; then
    echo "litestream: restore ok, starting replication"
    exec litestream replicate -config /app/litestream.yml -exec "node server.js"
  else
    echo "litestream: RESTORE FAILED (replica may be unavailable or over quota)."
    echo "litestream: starting WITHOUT replication so the existing backup is not overwritten."
    exec node server.js
  fi
else
  echo "litestream: REPLICA_BUCKET not set, running without replication"
  exec node server.js
fi
