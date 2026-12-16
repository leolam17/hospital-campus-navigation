"""啟動本機演示服務，並在就緒後開啟預覽頁。"""

import argparse
import os
import socket
import threading
import time
import webbrowser
from urllib.error import URLError
from urllib.request import urlopen

import uvicorn


def open_when_ready(url):
    """輪詢本機頁面，待服務回應後才開啟瀏覽器。"""
    for _ in range(50):
        try:
            with urlopen(url, timeout=0.3) as response:
                if response.status == 200:
                    webbrowser.open(url)
                    return
        except (URLError, TimeoutError):
            time.sleep(0.15)


def main():
    """解析本機服務埠、啟動瀏覽器輪詢並執行 Uvicorn。"""
    parser = argparse.ArgumentParser(description="啟動綜合醫院院區導航")
    parser.add_argument(
        "--port",
        type=int,
        default=int(os.environ.get("HOSPITAL_PORT", "4173")),
        help="本機服務埠，使用 0 可自動選擇可用埠（預設：4173）",
    )
    args = parser.parse_args()
    port = args.port
    if port == 0:
        # 讓作業系統分配尚未使用的本機埠。
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = probe.getsockname()[1]
    url = f"http://127.0.0.1:{port}/"
    print(f"院區導航：{url}", flush=True)
    print("按 Ctrl+C 停止演示。", flush=True)
    threading.Thread(target=open_when_ready, args=(url,), daemon=True).start()
    uvicorn.run("app:app", host="127.0.0.1", port=port, access_log=False)


if __name__ == "__main__":
    main()
