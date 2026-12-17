"""Giveaway scan: the correct answer of one question named in another question's text or explanation.

Usage: python3 scan_cross_bank.py [folder]    (default: backend/questiondata of this repository)
       python3 scan_cross_bank.py --self-check

Reads every *.json bank in the folder, test data (*Tests.json) excluded, and compares every question
that has options with every other one, because one match can mix banks and categories. Matching is
whole words, case-insensitive, for answers of 4+ characters; plain numbers and link targets are
ignored. Exit code 1 when there is a hit.
"""
import json
import re
import sys
from pathlib import Path

# Words that are answers somewhere but give nothing away, because questions use them as context:
# months, big platforms and the game's own theme words.
EXEMPT = set(
    "january february march april may june july august september october november december "
    "four tiktok facebook instagram tumblr youtube 4chan fortnite minecraft brainrot views".split()
)


def text(q):
    return q["question"] + " " + re.sub(r"\]\([^)]*\)", "]", q.get("explanation", ""))


def scan(banks):
    """banks: {name: [question]}. Returns [(source, answer, target)] with ids as name#index."""
    questions = [
        (f"{name}#{i}", q) for name, qs in banks.items() for i, q in enumerate(qs) if "options" in q
    ]
    assert len(questions) > 1, "nothing to compare: no banks with options"
    hits = []
    for source, q in questions:
        answer = q["options"][q["correctOption"] - 1].strip()
        if len(answer) < 4 or re.fullmatch(r"[\d.,%\s]+", answer) or answer.lower() in EXEMPT:
            continue
        pattern = re.compile(r"(?<!\w)" + re.escape(answer) + r"(?!\w)", re.I)
        hits += [(source, answer, target) for target, t in questions if target != source and pattern.search(text(t))]
    return hits


def self_check():
    q = lambda question, answer: {"question": question, "options": [answer, "b"], "correctOption": 1}
    assert scan({"a": [q("Which dog?", "Doge")], "b": [q("Who drew Doge?", "Nobody")]}) == [("a#0", "Doge", "b#0")]
    assert scan({"a": [q("Which dog?", "Doge"), q("Name a Dogecoin", "Nobody")]}) == []
    print("self-check ok")


def main(argv):
    if argv == ["--self-check"]:
        return self_check()
    folder = Path(argv[0]) if argv else Path(__file__).resolve().parents[4] / "backend" / "questiondata"
    banks = {
        p.stem: json.loads(p.read_text(encoding="utf-8"))
        for p in sorted(folder.glob("*.json"))
        if not p.stem.endswith("Tests")
    }
    hits = scan(banks)
    print(f"giveaway hits: {len(hits)}")
    for source, answer, target in hits:
        print(f"  {source} '{answer}' appears in {target}")
    return 1 if hits else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
