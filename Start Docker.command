#!/bin/zsh
cd -- "${0:A:h}" || exit 1
export HOSPITAL_PORT="${HOSPITAL_PORT:-4173}"

if ! command -v docker >/dev/null 2>&1; then
  print '找不到 Docker。請安裝並啟動 Docker Desktop。'
  read -r '?按 Enter 關閉。'
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  print '正在啟動 Docker Desktop…'
  if ! open -a Docker >/dev/null 2>&1; then
    print '找不到 Docker Desktop。請先安裝 Docker Desktop，再重試。'
    read -r '?按 Enter 關閉。'
    exit 1
  fi

  docker_ready=0
  for attempt in {1..90}; do
    if docker info >/dev/null 2>&1; then
      docker_ready=1
      break
    fi
    sleep 1
  done

  if (( ! docker_ready )); then
    print 'Docker Desktop 啟動逾時。請查看 Docker Desktop 狀態後重試。'
    read -r '?按 Enter 關閉。'
    exit 1
  fi
fi

if ! docker info >/dev/null 2>&1; then
  print '無法連接 Docker 引擎。請查看 Docker Desktop 狀態後重試。'
  read -r '?按 Enter 關閉。'
  exit 1
fi

stop_container() {
  docker compose down
}
trap stop_container EXIT

if ! docker compose up --build --detach --wait; then
  print 'Docker 啟動失敗。請查看上方錯誤訊息。'
  read -r '?按 Enter 關閉。'
  exit 1
fi

print "院區導航已啟動：http://127.0.0.1:${HOSPITAL_PORT}/"
print '按 Ctrl+C 停止 Docker 服務。'
open "http://127.0.0.1:${HOSPITAL_PORT}/"
docker compose logs --follow
