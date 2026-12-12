"""Public LIVE metadata adapter with bounded, sanitized failure reporting."""
import asyncio
import json
import logging
import re
import sys
from datetime import datetime, timezone
from tiktok_live_config import load_config, can_collect

def timestamp():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def diagnostic(kind, index, stage, exc):
    status = getattr(getattr(exc, "response", None), "status_code", None)
    status = status if type(status) is int and 100 <= status <= 599 else None
    print("TIKTOK_DIAG " + json.dumps({"kind": kind, "index": index,
        "stage": stage, "error": type(exc).__name__, "http": status}), file=sys.stderr, flush=True)

async def collect(logins, client_factory=None, account_errors=None, delay=2):
    if client_factory is None:
        from TikTokLive import TikTokLiveClient
        from TikTokLive.client.errors import UserNotFoundError, UserOfflineError, AgeRestrictedError
        client_factory = TikTokLiveClient
        account_errors = (UserNotFoundError, UserOfflineError, AgeRestrictedError)
    account_errors = account_errors or ()
    rows = []
    consecutive_unknown = 0
    for index, login in enumerate(logins, 1):
        client = None
        stage = "client"
        try:
            client = client_factory(unique_id="@" + login)
            stage = "is_live"
            live = await asyncio.wait_for(client.is_live(), timeout=15)
            if type(live) is not bool:
                raise ValueError("Invalid status")
            row = {"login": login, "status": "live" if live else "offline"}
            if live:
                stage = "room_id"
                room = await asyncio.wait_for(client.web.fetch_room_id_from_api(login), timeout=15)
                room_id = str(room)
                if not re.fullmatch(r"[1-9][0-9]{0,24}", room_id):
                    raise ValueError("Invalid room ID")
                stage = "room_info"
                info = await asyncio.wait_for(client.web.fetch_room_info(room_id=room), timeout=15)
                title = info.get("title")
                if not isinstance(title, str) or len(title) > 500:
                    raise ValueError("Invalid title")
                row.update(roomId=room_id, title=title)
                for src, dest in (("start_time", "startTime"), ("create_time", "createTime")):
                    val = info.get(src)
                    if type(val) is int and 0 < val < 10**15:
                        row[dest] = val
            consecutive_unknown = 0
        except account_errors as exc:
            # These errors do not prove offline. Do not retry or change the existing room.
            # Several consecutive failures may indicate an upstream access problem.
            diagnostic("unknown", index, stage, exc)
            consecutive_unknown += 1
            if consecutive_unknown >= 3:
                diagnostic("abort", index, stage, exc)
                raise
            row = {"login": login, "status": "unknown"}
        except Exception as exc:
            # Stop on timeouts, transport, unexpected response, auth/HTTP errors.
            diagnostic("abort", index, stage, exc)
            raise
        finally:
            if client is not None:
                try:
                    await client.web.close()
                except Exception as exc:
                    diagnostic("abort", index, "close", exc)
                    raise
        row["checkedAt"] = timestamp()
        rows.append(row)
        if index < len(logins):
            await asyncio.sleep(delay)
    if logins and all(row["status"] == "unknown" for row in rows):
        raise ValueError("No confirmed observations")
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
        print("TIKTOK_DIAG " + json.dumps({"kind": "batch_failed", "error": type(exc).__name__}), file=sys.stderr, flush=True)
        raise SystemExit(1)

if __name__ == "__main__":
    main()
