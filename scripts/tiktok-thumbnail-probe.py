"""Read-only thumbnail verification. No image URLs or bytes are retained.

Offline fixtures: python3 scripts/tiktok-thumbnail-probe.py --self-test
Authorized one-off probe: python3 scripts/tiktok-thumbnail-probe.py --live HANDLE
"""
import argparse
import asyncio
import json
import re
import unittest
from tiktok_live_config import load_config
from urllib.parse import urlsplit
from urllib.request import Request, build_opener, HTTPRedirectHandler

CDN_SUFFIXES = ("tiktokcdn.com", "tiktokcdn-us.com", "tiktokcdn-eu.com")
FIELDS = {
    "cover": ("cover",),
    "owner.avatar_thumb": ("owner", "avatar_thumb"),
    "owner.avatar_medium": ("owner", "avatar_medium"),
    "owner.avatar_large": ("owner", "avatar_large"),
}

def approved_url(value):
    if not isinstance(value, str) or len(value) > 4096 or any(ord(c) < 33 for c in value):
        return False
    try:
        u = urlsplit(value)
        return (u.scheme == "https" and u.username is None and u.password is None
                and u.port in (None, 443) and not u.fragment
                and any(u.hostname and (u.hostname == s or u.hostname.endswith("." + s))
                        for s in CDN_SUFFIXES))
    except ValueError:
        return False

def candidates(info):
    result = {}
    for label, keys in FIELDS.items():
        node = info
        for key in keys:
            node = node.get(key) if isinstance(node, dict) else None
        if not isinstance(node, dict):
            result[label] = {"present": False, "urls": []}
            continue
        urls = node.get("url_list")
        if not isinstance(urls, list):
            urls = []
        result[label] = {
            "present": True, "urls": [u for u in urls[:20] if approved_url(u)],
            "width": node.get("width") if type(node.get("width")) is int else None,
            "height": node.get("height") if type(node.get("height")) is int else None,
        }
    return result

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def image_signature(header):
    if header.startswith(b"\xff\xd8\xff"): return "jpeg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"): return "png"
    if header[:4] == b"RIFF" and header[8:12] == b"WEBP": return "webp"
    if header.startswith((b"GIF87a", b"GIF89a")): return "gif"
    return None

def verify_image(url):
    if not approved_url(url):
        return {"verified": False}
    try:
        req = Request(url, headers={"User-Agent": "jigdule authorized thumbnail probe", "Range": "bytes=0-63"})
        with build_opener(NoRedirect()).open(req, timeout=10) as response:
            kind = image_signature(response.read(64))
            mime = response.headers.get_content_type()
            return {"verified": bool(kind and mime.startswith("image/")), "format": kind,
                    "http_status": response.status, "content_type": mime}
    except Exception as exc:
        # Avoid printing URL, query, response bodies, or exception text.
        return {"verified": False, "error_type": type(exc).__name__}

async def probe(login):
    from TikTokLive import TikTokLiveClient
    client = TikTokLiveClient(unique_id="@" + login)
    try:
        live = await asyncio.wait_for(client.is_live(), timeout=15)
        if live is not True:
            return {"live": False, "note": "Not confirmed live; no image request"}
        room = await asyncio.wait_for(client.web.fetch_room_id_from_api(login), timeout=15)
        info = await asyncio.wait_for(client.web.fetch_room_info(room_id=room), timeout=15)
        report = {"live": True, "fields": {}}
        for key, value in candidates(info).items():
            urls = value.pop("urls")
            # At most one image request per field. No raw URLs, media, or response retained.
            report["fields"][key] = dict(value, approved_url_count=len(urls),
                                         image=verify_image(urls[0]) if urls else None)
        return report
    finally:
        await client.web.close()

class Fixtures(unittest.TestCase):
    def test_cover_and_avatar_are_distinct(self):
        cover = "https://p16-webcast.tiktokcdn.com/example.jpg"
        avatar = "https://p16-webcast.tiktokcdn.com/avatar.webp"
        result = candidates({"cover": {"url_list": [cover], "width": 720, "height": 720},
                             "owner": {"avatar_thumb": {"url_list": [avatar]}}})
        self.assertEqual(result["cover"]["urls"], [cover])
        self.assertEqual(result["cover"]["width"], 720)
        self.assertEqual(result["owner.avatar_thumb"]["urls"], [avatar])
        self.assertFalse(result["owner.avatar_large"]["present"])

    def test_invalid_urls_rejected(self):
        for u in ["http://p16.tiktokcdn.com/a", "https://tiktokcdn.com.evil.example/a",
                  "https://user@tiktokcdn.com/a", "https://tiktokcdn.com:8080/a",
                  "https://127.0.0.1/a", "https://tiktokcdn.com/a#fragment", None]:
            self.assertFalse(approved_url(u))
        self.assertTrue(approved_url("https://p16.tiktokcdn.com/a?x=abc"))

    def test_missing_and_invalid_shapes(self):
        self.assertEqual(candidates(None)["cover"]["urls"], [])
        self.assertEqual(candidates({"cover": {"url_list": "not an array"}})["cover"]["urls"], [])

    def test_image_magic(self):
        self.assertEqual(image_signature(b"\xff\xd8\xff\x00"), "jpeg")
        self.assertEqual(image_signature(b"\x89PNG\r\n\x1a\n"), "png")
        self.assertEqual(image_signature(b"RIFF1234WEBP"), "webp")
        self.assertIsNone(image_signature(b"<html>"))

def main():
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--self-test", action="store_true")
    group.add_argument("--live")
    args = parser.parse_args()
    if args.self_test:
        result = unittest.TextTestRunner(verbosity=2).run(unittest.defaultTestLoader.loadTestsFromTestCase(Fixtures))
        raise SystemExit(0 if result.wasSuccessful() else 1)
    if not load_config()["permissionConfirmed"]:
        raise SystemExit("Live thumbnail probe requires documented permission")
    if not re.fullmatch(r"[a-zA-Z0-9_.]{1,30}", args.live):
        raise SystemExit("Invalid handle")
    try:
        print(json.dumps(asyncio.run(probe(args.live)), ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({"error_type": type(exc).__name__}))
        raise SystemExit(1)

if __name__ == "__main__":
    main()
