#!/bin/sh
if [ -n "$REPLICA_BUCKET" ]; then
  echo "litestream: restoring $DB_PATH if replica exists"
  litestream restore -if-replica-exists -config /app/litestream.yml "$DB_PATH"
  echo "litestream: starting replication"
  exec litestream replicate -config /app/litestream.yml -exec "node server.js"
else
  echo "litestream: REPLICA_BUCKET not set, running without replication"
  exec node server.js
fi
