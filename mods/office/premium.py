#!/usr/bin/env python3
"""Agent Office premium currency: what your agents' usage would have cost at API list prices,
counted from the moment the game first ran (so everybody starts at zero).

Sources:
  - Claude Code session logs: ~/.claude/projects/**/*.jsonl
  - nuncius run log (Codex, Cursor), if present: ~/.nuncius/usage.jsonl

Usage: premium.py <state-file>
Prints JSON: {"startedAt", "total", "providers": {...}, "unpricedTokens", "updatedAt"}

The first run only records how far every log has grown; later runs read just the bytes
appended since, so this stays cheap even with gigabytes of logs.
"""
import json, os, sys, time
from datetime import datetime

HOME = os.path.expanduser("~")
CLAUDE_DIR = os.path.join(HOME, ".claude", "projects")
NUNCIUS_LOG = os.path.join(HOME, ".nuncius", "usage.jsonl")
SEEN_DAYS = 3  # remember API-call ids this long to drop duplicate log lines

# USD per million tokens: input, output, cache read, cache write 5m, cache write 1h
# (None: 1.25x / 2x input). Keep in step with current API list prices.
PRICES = {
    "claude-fable-5-2": (8, 40, 0.20, 10, 16),
    "claude-mythos-5-2": (8, 40, 0.20, 10, 16),
    "claude-fable-5-1": (10, 50, 0.25, None, None),
    "claude-mythos-5-1": (10, 50, 0.25, None, None),
    "claude-opus-5-5": (4, 20, 0.20, None, None),
    "claude-opus-5": (5, 25, 0.50, None, None),
    "claude-opus-4-8": (5, 25, 0.50, None, None),
    "claude-opus-4-7": (5, 25, 0.50, None, None),
    "claude-opus-4-6": (5, 25, 0.50, None, None),
    "claude-sonnet-5-5": (2, 10, 0.10, None, None),
    "claude-sonnet-5": (2, 10, 0.20, None, None),
    "claude-sonnet-4-6": (3, 15, 0.30, None, None),
    "claude-haiku-5-5": (0.10, 0.50, 0.01, None, None),
    "claude-haiku-4-5": (1, 5, 0.10, None, None),
    "gpt-6.1-sol": (2, 10, 0.10, None, None),
}
FAST = {"claude-opus-5-5": (8, 40), "claude-fable-5-2": (16, 80), "claude-mythos-5-2": (16, 80)}


def price_for(model):
    if not model:
        return None, None
    m = model.lower()
    if m.startswith("cursor-"):
        m = m[len("cursor-"):]
    for key in sorted(PRICES, key=len, reverse=True):  # longest prefix wins
        if m == key or m.startswith(key + "-") or m.startswith(key + "@"):
            return key, PRICES[key]
    return None, None


def cost(model, inp, cr, cw5, cw1, out, fast=False):
    key, p = price_for(model)
    if not p:
        return None
    pin, pout, pread, pw5, pw1 = p
    if fast and key in FAST:
        mult = FAST[key][0] / pin
        pin, pout, pread = FAST[key][0], FAST[key][1], pread * mult
        pw5 = pw5 * mult if pw5 else None
        pw1 = pw1 * mult if pw1 else None
    pw5 = pw5 if pw5 is not None else pin * 1.25
    pw1 = pw1 if pw1 is not None else pin * 2
    return (inp * pin + cr * pread + cw5 * pw5 + cw1 * pw1 + out * pout) / 1e6


def parse_ts(s):
    try:
        return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()
    except Exception:
        return None


def claude_record(line):
    if '"usage"' not in line or '"assistant"' not in line:
        return None
    try:
        d = json.loads(line)
    except Exception:
        return None
    if d.get("type") != "assistant":
        return None
    m = d.get("message") or {}
    u = m.get("usage") or {}
    model = m.get("model")
    if not u or not model or model.startswith("<"):
        return None
    ts = parse_ts(d.get("timestamp") or "")
    if ts is None:
        return None
    cc = u.get("cache_creation") or {}
    cw_total = u.get("cache_creation_input_tokens") or 0
    cw1 = cc.get("ephemeral_1h_input_tokens") or 0
    cw5 = cc.get("ephemeral_5m_input_tokens")
    cw5 = cw5 if cw5 is not None else max(cw_total - cw1, 0)
    return dict(key=f'{m.get("id")}:{d.get("requestId")}', ts=ts, model=model,
                inp=u.get("input_tokens") or 0, cr=u.get("cache_read_input_tokens") or 0,
                cw5=cw5, cw1=cw1, out=u.get("output_tokens") or 0, fast=u.get("speed") == "fast")


def read_new(path, offset):
    """Lines appended since offset (whole lines only) and the new offset."""
    with open(path, "rb") as f:
        f.seek(offset)
        chunk = f.read()
    end = chunk.rfind(b"\n") + 1  # leave a half-written last line for next time
    return [raw.decode("utf-8", "replace") for raw in chunk[:end].splitlines()], offset + end


def add(state, provider, r):
    c = cost(r["model"], r["inp"], r["cr"], r["cw5"], r["cw1"], r["out"], r["fast"])
    if c is None:
        state["unpricedTokens"] += r["inp"] + r["cr"] + r["cw5"] + r["cw1"] + r["out"]
        return
    state["total"] += c
    state["providers"][provider] = state["providers"].get(provider, 0.0) + c


def claude_files():
    for root, _dirs, files in os.walk(CLAUDE_DIR):
        for name in files:
            if name.endswith(".jsonl"):
                yield os.path.join(root, name)


def main():
    state_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        HOME, ".config", "herdr-app", "data", "office", "premium-state.json")
    try:
        with open(state_path) as f:
            state = json.load(f)
    except Exception:
        state = None
    now = time.time()
    first = state is None
    if first:
        state = {"startedAt": now, "files": {}, "nuncius": 0, "seen": {},
                 "total": 0.0, "providers": {}, "unpricedTokens": 0}

    started = state["startedAt"]
    seen = state["seen"]
    files = {}
    for path in claude_files():
        try:
            size = os.path.getsize(path)
        except OSError:
            continue
        offset = state["files"].get(path)
        if first:
            files[path] = size
            continue
        if offset is None or offset > size:
            offset = 0  # a new (or rewritten) log: read it all, the timestamp filter keeps it fair
        if size > offset:
            try:
                lines, offset = read_new(path, offset)
            except OSError:
                continue
            for line in lines:
                r = claude_record(line)
                if not r or r["ts"] < started or r["key"] in seen:
                    continue  # older than the game, or a duplicate (one call is logged per content block)
                seen[r["key"]] = r["ts"]
                add(state, "claude", r)
        files[path] = offset
    state["files"] = files

    try:
        size = os.path.getsize(NUNCIUS_LOG)
    except OSError:
        size = None
    if size is not None:
        offset = state.get("nuncius", 0)
        if first:
            offset = size
        elif offset > size:
            offset = 0
        if size > offset:
            lines, offset = read_new(NUNCIUS_LOG, offset)
            for line in lines:
                try:
                    d = json.loads(line)
                except Exception:
                    continue
                tool, u = d.get("tool"), d.get("usage") or {}
                ts = parse_ts(d.get("startedAt") or "")
                if not u or ts is None or ts < started:
                    continue
                total_in = u.get("inputTokens") or 0
                cached = u.get("cachedInputTokens") or 0
                model = d.get("model") or (d.get("modelsReported") or [None])[0]
                add(state, tool or "other", dict(model=model, inp=max(total_in - cached, 0), cr=cached,
                                                 cw5=0, cw1=0, out=u.get("outputTokens") or 0, fast=False))
        state["nuncius"] = offset

    cutoff = now - SEEN_DAYS * 86400
    state["seen"] = {k: ts for k, ts in seen.items() if ts >= cutoff}

    os.makedirs(os.path.dirname(state_path), exist_ok=True)
    tmp = state_path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(state, f, separators=(",", ":"))
    os.replace(tmp, state_path)

    json.dump({"startedAt": started, "total": state["total"], "providers": state["providers"],
               "unpricedTokens": state["unpricedTokens"], "updatedAt": now}, sys.stdout)


if __name__ == "__main__":
    main()
