"""Opt-in public LIVE metadata adapter; not invoked by CI tests."""
import asyncio
import json
import logging
import re
import sys
from datetime import datetime, timezone
from tiktok_live_config import load_config, can_collect

async def collect(logins):
    from TikTokLive import TikTokLiveClient
    rows = []
    for login in logins:
        client = TikTokLiveClient(unique_id="@" + login)
        try:
            live = await asyncio.wait_for(client.is_live(), timeout=15)
            if type(live) is not bool:
                raise ValueError("Invalid status")
            row = {"login": login, "status": "live" if live else "offline"}
            if live:
                room = await asyncio.wait_for(client.web.fetch_room_id_from_api(login), timeout=15)
                room_id = str(room)
                if not re.fullmatch(r"[1-9][0-9]{0,24}", room_id):
                    raise ValueError("Invalid room ID")
                info = await asyncio.wait_for(client.web.fetch_room_info(room_id=room), timeout=15)
                title = info.get("title")
                if not isinstance(title, str) or len(title) > 500:
                    raise ValueError("Invalid title")
                # No raw response, viewer information, media, chat, or remote images.
                row.update(roomId=room_id, title=title)
                for src, dest in (("start_time", "startTime"), ("create_time", "createTime")):
                    val = info.get(src)
                    if type(val) is int and 0 < val < 10**15:
                        row[dest] = val
            row["checkedAt"] = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            rows.append(row)
        finally:
            await client.web.close()
        await asyncio.sleep(2)
    return rows

def main():
    if not can_collect(load_config()):
        raise SystemExit("TikTok automated access not authorized")
    logging.disable(logging.CRITICAL)
    logins = json.load(sys.stdin)
    if (not isinstance(logins, list) or len(logins) > 100 or
        any(not isinstance(x, str) or not re.fullmatch(r"[a-z0-9_.]{1,30}", x) for x in logins) or
        len(set(logins)) != len(logins)):
        raise SystemExit("Invalid TikTok target list")
    try:
        print(json.dumps(asyncio.run(collect(logins)), ensure_ascii=False))
    except Exception as exc:
        # Fail the whole batch, no retry or partial publication.
        print("TikTok observation failed: " + type(exc).__name__, file=sys.stderr)
        raise SystemExit(1)

if __name__ == "__main__":
    main()
