"""Prints a Delphi enum's names in declaration order (= their ordinal values) from RTTI.

    python3 -I tools/re/rtti_enum.py reference/extract/app/EasyWorship.arm64 ptSong etText

RTTI stores an enum's names as consecutive Pascal short strings (a length byte,
then the name). Give any member; the script finds the run that contains it and
walks back to the run's start (members share the two-letter prefix).
"""
import re
import sys

data = open(sys.argv[1], "rb").read()


def run_at(pos):
    names = []
    while pos < len(data):
        n = data[pos]
        name = data[pos + 1:pos + 1 + n]
        if n == 0 or n > 63 or not re.fullmatch(rb"[A-Za-z_][A-Za-z0-9_]*", name):
            break
        names.append(name.decode())
        pos += 1 + n
    return names


for member in sys.argv[2:]:
    anchor = bytes([len(member)]) + member.encode()
    at = data.find(anchor)
    if at < 0:
        print(f"{member}: not found")
        continue
    prefix = member[:2]
    start = at
    for back in range(1, 4000):
        names = run_at(at - back)
        # a valid start parses as a run of same-prefix names reaching past the anchor
        if names and all(x.startswith(prefix) for x in names[:2]) and at - back + sum(1 + len(x) for x in names) > at:
            start = at - back
    names = run_at(start)
    print(f"{member}: " + ", ".join(f"{i}={x}" for i, x in enumerate(names) if x.startswith(prefix)))
