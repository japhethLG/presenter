"""Prints verses from an EasyWorship .ewb Bible (format described in docs/formats.md).

    python3 -I tools/re/ewb_dump.py KJV.ewb 43 3 16      one verse
    python3 -I tools/re/ewb_dump.py KJV.ewb --check      decode every book, check the index covers each stream
"""
import sqlite3
import struct
import sys
import zlib


def ref_fields(ref):
    # ref = 0x22000000 + book<<18 + chapter<<10 + verse<<2; the top 7 bits (17) are constant
    return (ref >> 18) & 0x7F, (ref >> 10) & 0xFF, (ref >> 2) & 0xFF


def book_verses(db, book):
    stream, = db.execute("select stream from streams where rowid=?", (book,)).fetchone()
    index, = db.execute("select verse_info from books where rowid=?", (book,)).fetchone()
    # UTF-8 on disk, but offsets and lengths count UTF-16 code units (Delphi strings)
    text = zlib.decompress(stream).decode("utf-8").encode("utf-16-le")
    for i in range(len(index) // 8):
        packed, ref = struct.unpack_from("<II", index, i * 8)
        start = 2 + (packed >> 10)
        end = start + (packed & 0x3FF)
        yield ref_fields(ref), text[start * 2:end * 2].decode("utf-16-le").strip(), end, len(text) // 2


def main():
    db = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
    if sys.argv[2] == "--check":
        total = 0
        for book, in db.execute("select rowid from books order by rowid").fetchall():
            verses = list(book_verses(db, book))
            assert verses[-1][2] == verses[-1][3], f"book {book}: index does not end at the stream end"
            total += len(verses)
        print(f"ok: {total} verses")
        return
    want = tuple(int(a) for a in sys.argv[2:5])
    for fields, text, _, _ in book_verses(db, want[0]):
        if fields == want:
            print(text)


main()
