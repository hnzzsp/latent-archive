#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""从线上站拉取全部图片资源到本地镜像。"""
import json, os, urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed

BASE = "https://latent-archive-y0xucg7embg.qoder.website/"
HERE = os.path.dirname(os.path.abspath(__file__))

d = json.load(open(os.path.join(HERE, "data.json"), encoding="utf-8"))
paths = set()
for w in d["works"]:
    for key in ("t", "l"):
        p = w.get(key)
        if p:
            paths.add("i/" + p)
    for v in w.get("vs", []):
        for key in ("t", "l"):
            p = v.get(key)
            if p:
                paths.add("i/" + p)

# 其他静态资源
paths.update(["assets/mascot-teto.webp", "assets/mascot-miku.webp"])
paths = sorted(paths)
print("total assets", len(paths))


def fetch(rel):
    out = os.path.join(HERE, rel.replace("/", os.sep))
    if os.path.exists(out) and os.path.getsize(out) > 100:
        return rel, "skip", os.path.getsize(out)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    for attempt in range(3):
        try:
            urllib.request.urlretrieve(BASE + rel, out)
            return rel, "ok", os.path.getsize(out)
        except Exception as e:
            if attempt == 2:
                return rel, "FAIL " + str(e)[:60], 0
    return rel, "FAIL", 0


ok = fail = 0
with ThreadPoolExecutor(max_workers=8) as ex:
    futs = {ex.submit(fetch, p): p for p in paths}
    for fut in as_completed(futs):
        rel, status, size = fut.result()
        if status.startswith("FAIL"):
            fail += 1
            print("FAIL", rel, status)
        else:
            ok += 1
        if (ok + fail) % 100 == 0:
            print("progress", ok + fail, "/", len(paths))
print("done ok=%d fail=%d" % (ok, fail))
