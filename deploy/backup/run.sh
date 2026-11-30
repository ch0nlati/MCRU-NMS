#!/bin/sh
set -eu
HOUR="${BACKUP_HOUR:-2}"
printf '15 %s * * * /bin/sh /scripts/backup.sh >> /proc/1/fd/1 2>&1\n' "$HOUR" > /etc/crontabs/root
echo "[backup] cron daily 0$HOUR:15 UTC retention=${BACKUP_RETENTION_DAYS:-14}d"
exec crond -f -l 2
