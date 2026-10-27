"""Copies EasyWorship's own slide renders out of its thumbnail cache, for tools/e2e/render.mjs.

    python3 -I tools/re/ew_thumbs.py [profile] [outdir]

profile defaults to /Users/Shared/Softouch/Easyworship/Default, outdir to
reference/renders. EasyWorship fills Options/<Profile>.ewo/Thumbnails/slide.thumb.6.db
as slides are shown in its window (docs/formats.md). Song renders are matched
to slides through SongWords.slide_uids; the rest are listed without a slide.
Writes <outdir>/song-<id>-<slide>.png and <outdir>/manifest.json.
"""
import glob
import json
import os
import sqlite3
import sys

profile = sys.argv[1] if len(sys.argv) > 1 else "/Users/Shared/Softouch/Easyworship/Default"
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), "../../reference/renders")
os.makedirs(out, exist_ok=True)


def ro(path):
    db = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    db.create_collation("UTF8_U_CI", lambda a, b: (a.lower() > b.lower()) - (a.lower() < b.lower()))
    return db


data = os.path.join(profile, "v6.1/Databases/Data")
songs = ro(os.path.join(data, "Songs.db"))
words = ro(os.path.join(data, "SongWords.db"))
manifest = []
for cache in glob.glob(os.path.join(profile, "v6.1/Options/*.ewo/Thumbnails/slide.thumb.*.db")):
    for item_type, item_id, uid, size, png in ro(cache).execute(
        "select item_type, item_id, slide_uid, thumbnail_size, thumbnail from thumbnails order by item_type, item_id, rowid"
    ):
        song = songs.execute("select title, author, copyright, reference_number from song where rowid = ?", (item_id,)).fetchone()
        uids = words.execute("select slide_uids from word where song_id = ?", (item_id,)).fetchone()
        if item_type != 2 or not song or not uids or uid not in uids[0].split(","):
            manifest.append({"item_type": item_type, "item_id": item_id, "slide_uid": uid, "note": "not matched to a song slide"})
            continue
        slide = uids[0].split(",").index(uid)
        name = f"song-{item_id}-{slide + 1}.png"
        with open(os.path.join(out, name), "wb") as f:
            f.write(png)
        manifest.append({
            "file": name, "song_id": item_id, "title": song[0], "author": song[1], "copyright": song[2], "ccli": song[3] or "",
            "slide": slide, "slide_uid": uid, "size": size,
        })
with open(os.path.join(out, "manifest.json"), "w") as f:
    json.dump(manifest, f, indent=1)
print(f"{sum('file' in m for m in manifest)} song slide renders, {sum('file' not in m for m in manifest)} other, in {out}")
