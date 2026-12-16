#!/bin/zsh
cd -- "${0:A:h}" || exit 1
# ponytail: prefer the project's known-good environment before global Python installs.
for candidate in "${PWD}/.venv/bin/python" python3 "$HOME/anaconda3/bin/python3" "$HOME/miniconda3/bin/python3"; do
  if "$candidate" -c 'import fastapi, uvicorn' 2>/dev/null; then
    exec "$candidate" launch.py
  fi
done
print '找不到已安裝 FastAPI 和 Uvicorn 的 Python。請查看 README.md 的首次安裝說明。'
read -r '?按 Enter 關閉。'
exit 1
