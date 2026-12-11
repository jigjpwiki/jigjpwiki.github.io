"""Shared on-disk TikTok configuration; no repository variables required."""
import json
from pathlib import Path

KEYS = {"enabled", "permissionConfirmed", "publicHistoryApproved"}

def load_config(path=None):
    if path is None:
        path = Path(__file__).with_name("tiktok-live-config.json")
    with open(path, encoding="utf-8") as file:
        config = json.load(file)
    if not isinstance(config, dict) or set(config) != KEYS or any(type(v) is not bool for v in config.values()):
        raise ValueError("Invalid TikTok LIVE configuration")
    return config

def can_collect(config):
    return all(config.get(key) is True for key in KEYS)
