"""Cross-bank giveaway scan: a correct answer of one bank named in another bank's question text or explanation.

Same rule as the per-bank scans (whole words, case-insensitive, answers of 4+ characters,
plain numbers ignored, link targets stripped), applied across all banks (any bank size).
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

Q = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4] / ".claude" / "context" / "research" / "content-banks" / "questions"  # the local context folder (git-excluded: pass the folder when run elsewhere)
banks = {p.stem: json.loads(p.read_text(encoding="utf-8")) for p in sorted(Q.glob("*.json"))}
assert banks, f"no banks in {Q}"  # sizes are each bank's own check; this scan works at any size


def text(q):
    return q["question"] + " " + re.sub(r"\]\([^)]*\)", "]", q["explanation"])


EXEMPT = {m.lower() for m in "January February March April May June July August September October November December Four TikTok Facebook Instagram Tumblr YouTube 4chan Fortnite Minecraft Brainrot Views".split()}
hits = []
for a_bank, qs in banks.items():
    for i, q in enumerate(qs):
        ans = q["options"][q["correctOption"] - 1].strip()
        if len(ans) < 4 or re.fullmatch(r"[\d.,%\s]+", ans):
            continue
        if ans.lower() in EXEMPT:
            continue
        pat = re.compile(r"(?<!\w)" + re.escape(ans) + r"(?!\w)", re.I)
        for t_bank, tqs in banks.items():
            if t_bank == a_bank:
                continue
            for j, t in enumerate(tqs):
                if pat.search(text(t)):
                    hits.append((a_bank, i, ans, t_bank, j))

by_answer = Counter((h[0], h[1], h[2]) for h in hits)
print(f"cross-bank hits {len(hits)} over {len(by_answer)} answers")
for (b, i, ans), n in by_answer.most_common():
    where = sorted({f"{h[3]}#{h[4]}" for h in hits if (h[0], h[1]) == (b, i)})
    print(f"  {b}#{i} '{ans}': {n} -> {', '.join(where[:6])}{' ...' if len(where) > 6 else ''}")
sys.exit(1 if hits else 0)
