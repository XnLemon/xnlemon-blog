#!/usr/bin/env python3
"""
XnLemon Mac Live Presence Reporter
- Zero third-party dependencies, zero Accessibility popups (uses lsappinfo/ioreg/pmset).
- Privacy-first whitelist: never leaks browser URLs, window titles, or private chat apps.
- Optional Now Playing from Apple Music / Spotify (only if already running).
"""

import argparse
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.request

ENV_PATH = os.path.expanduser("~/.config/xnlemon-status/env")

# Whitelist: raw macOS LSDisplayName -> (day_activity, night_activity, public_app_label)
APP_WHITELIST = {
    "Antigravity": ("正在写点代码", "深夜还在写代码", "Antigravity"),
    "Cursor": ("正在写点代码", "深夜还在写代码", "Cursor"),
    "Code": ("正在写点代码", "深夜还在写代码", "VS Code"),
    "Visual Studio Code": ("正在写点代码", "深夜还在写代码", "VS Code"),
    "Zed": ("正在写点代码", "深夜还在写代码", "Zed"),
    "Xcode": ("正在写点代码", "深夜还在写代码", "Xcode"),
    "IntelliJ IDEA": ("正在写点代码", "深夜还在写代码", "IDEA"),
    "WebStorm": ("正在写点代码", "深夜还在写代码", "WebStorm"),
    "PyCharm": ("正在写点代码", "深夜还在写代码", "PyCharm"),
    "Terminal": ("在终端折腾东西", "深夜在终端折腾", "Terminal"),
    "iTerm2": ("在终端折腾东西", "深夜在终端折腾", "iTerm2"),
    "Warp": ("在终端折腾东西", "深夜在终端折腾", "Warp"),
    "Ghostty": ("在终端折腾东西", "深夜在终端折腾", "Ghostty"),
    "Figma": ("画点界面中", "深夜画点界面", "Figma"),
    "Sketch": ("画点界面中", "深夜画点界面", "Sketch"),
    "Arc": ("在网上随便逛逛", "深夜在网上闲逛", "Arc"),
    "Google Chrome": ("在网上随便逛逛", "深夜在网上闲逛", "Chrome"),
    "Safari": ("在网上随便逛逛", "深夜在网上闲逛", "Safari"),
    "Firefox": ("在网上随便逛逛", "深夜在网上闲逛", "Firefox"),
    "Dia": ("在网上随便逛逛", "深夜在网上闲逛", "Dia"),
    "Obsidian": ("正在记录想法", "深夜慢慢写字", "Obsidian"),
    "Notion": ("正在整理笔记", "深夜整理笔记", "Notion"),
    "Typora": ("正在慢慢写字", "深夜慢慢写字", "Typora"),
    "Notes": ("随手记点东西", "深夜随手记点东西", "Notes"),
    "备忘录": ("随手记点东西", "深夜随手记点东西", "Notes"),
    "Music": ("放空听歌中", "深夜放空听歌", "Music"),
    "Spotify": ("放空听歌中", "深夜放空听歌", "Spotify"),
    "NeteaseMusic": ("放空听歌中", "深夜放空听歌", "网易云音乐"),
    "QQMusic": ("放空听歌中", "深夜放空听歌", "QQ 音乐"),
    "Finder": ("整理文件里", "深夜整理文件", "Finder"),
    "访达": ("整理文件里", "深夜整理文件", "Finder"),
    "Preview": ("安静看文档中", "深夜看文档中", "Preview"),
}


def run_cmd(cmd, timeout=3):
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        return res.stdout.strip() if res.returncode == 0 else ""
    except Exception:
        return ""


def load_env():
    cfg = {}
    if not os.path.exists(ENV_PATH):
        return cfg
    with open(ENV_PATH, "r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            cfg[k.strip()] = v.strip()
    return cfg


def get_front_app():
    asn = run_cmd(["/usr/bin/lsappinfo", "front"])
    if not asn:
        return ""
    out = run_cmd(["/usr/bin/lsappinfo", "info", "-only", "name", asn])
    m = re.search(r'"LSDisplayName"="([^"]+)"', out)
    return m.group(1) if m else ""


def get_idle_seconds():
    out = run_cmd(["/usr/sbin/ioreg", "-c", "IOHIDSystem"])
    m = re.search(r'"HIDIdleTime"\s*=\s*(\d+)', out)
    return int(m.group(1)) // 1_000_000_000 if m else 0


def get_battery():
    out = run_cmd(["/usr/bin/pmset", "-g", "batt"])
    m = re.search(r"(\d+)%", out)
    pct = int(m.group(1)) if m else None
    charging = ("AC Power" in out) or ("charging;" in out and "discharging;" not in out)
    return pct, charging


def is_process_running(proc_name):
    return bool(run_cmd(["/usr/bin/pgrep", "-x", proc_name]))


def get_now_playing():
    # Apple Music
    if is_process_running("Music"):
        script = (
            'tell application "Music" to if player state is playing then '
            'return (name of current track) & " — " & (artist of current track)'
        )
        track = run_cmd(["/usr/bin/osascript", "-e", script], timeout=2)
        if track:
            return track[:64]

    # Spotify
    if is_process_running("Spotify"):
        script = (
            'tell application "Spotify" to if player state is playing then '
            'return (name of current track) & " — " & (artist of current track)'
        )
        track = run_cmd(["/usr/bin/osascript", "-e", script], timeout=2)
        if track:
            return track[:64]

    return None


def map_activity(raw_app, idle_sec):
    hour = datetime.datetime.now().hour
    is_late_night = 0 <= hour < 6

    if idle_sec >= 600:
        return ("深夜小憩中" if is_late_night else "离开电脑一会儿"), None

    if raw_app in APP_WHITELIST:
        day_txt, night_txt, pub_app = APP_WHITELIST[raw_app]
        return (night_txt if is_late_night else day_txt), pub_app

    return ("深夜还在电脑前" if is_late_night else "正在电脑前"), None


def post_payload(url, token, payload):
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
            "User-Agent": "XnLemon-Mac-Reporter/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        return resp.status, resp.read().decode("utf-8", errors="replace")


def main():
    parser = argparse.ArgumentParser(description="Report Mac live status to xnlemon.top")
    parser.add_argument("--manual", type=str, help="Set custom status text")
    parser.add_argument("--minutes", type=int, default=60, help="Minutes for manual status")
    parser.add_argument("--clear", action="store_true", help="Clear manual override")
    args = parser.parse_args()

    cfg = load_env()
    url = cfg.get("XNLEMON_STATUS_URL")
    token = cfg.get("XNLEMON_STATUS_TOKEN")
    if not url or not token:
        print(f"Missing config in {ENV_PATH}", file=sys.stderr)
        sys.exit(1)

    if args.manual:
        payload = {"manualText": args.manual, "manualMinutes": args.minutes}
    else:
        raw_app = get_front_app()
        idle_sec = get_idle_seconds()
        battery, charging = get_battery()
        music = get_now_playing()
        activity, pub_app = map_activity(raw_app, idle_sec)
        payload = {
            "activity": activity,
            "app": pub_app,
            "music": music,
            "battery": battery,
            "charging": charging,
            "idleSec": idle_sec,
        }
        if args.clear:
            payload["clearManual"] = True

    code, body = post_payload(url, token, payload)
    print(f"HTTP {code}: {body}")


if __name__ == "__main__":
    main()
