#!/bin/sh
set -eu
for port in 43241 43248 43249; do
  health=healthz
  if [ "$port" = 43241 ]; then health=readyz; fi
  if ! curl -fsS --max-time 2 "http://127.0.0.1:$port/$health" >/dev/null 2>&1; then
    ssh -fNT -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
      -L "127.0.0.1:$port:127.0.0.1:$port" root@10.0.1.181
    curl -fsS --max-time 10 "http://127.0.0.1:$port/$health" >/dev/null
  fi
done
printf '%s\n' '管理员 http://127.0.0.1:43241/admin/server-apps' '员工甲 http://127.0.0.1:43248' '员工乙 http://127.0.0.1:43249'
