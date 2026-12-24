"""Long-run progression simulation for The Rizz Quiz: XP, levels and coins per player type.

Replays real per-player match results recorded by the local match simulator
(the work's local context folder: `.claude/context/evidence/sim/*.jsonl`, field `players`; git-excluded, so pass the
folder as the first argument when run elsewhere) for each player profile and each
candidate daily-XP rule, and prints days to levels, what a match past the daily slowdown
is worth, the grinder-to-regular ratio, and days to afford each price.

Edit the CONSTANTS block for a new design; keep SEED so runs are repeatable.
Run: python progression_sim.py   (Python 3.9+, standard library only)
"""
import json
import random
import sys
from pathlib import Path

# ---- CONSTANTS (current values and where they come from) ---------------------------------
SIM = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parents[4] / ".claude" / "context" / "evidence" / "sim"  # the local context folder (git-excluded: pass the folder when run elsewhere)
SEED = 20261217
PROFILES = {"casual 3/day": 3, "regular 10/day": 10, "grinder 50/day": 50}  # assumed player types
RULES = [(5, 0.15, 0.10), (5, 0.15, 0.20), (5, 0.15, 0.30)]  # (full-XP matches, step down, floor); owner approved 0.20
FIRST_MATCH_BONUS = 50          # XP, first finished match of the day (owner-approved XP card)
COINS_PER_LEVEL = 25            # owner-approved level reward
COINS_PER_10TH_LEVEL = 250      # owner-approved milestone reward (replaces the 25 on that level)
PRICES = {"power-up": 40, "common": 200, "uncommon": 600, "rare": 1500, "legendary": 4500}  # coins; power-up from backend/routes/shop.js, cosmetic tiers owner-approved (R178)
VERSUS_WIN_XP = 0               # removed by the owner (R185): a win paid colluding accounts more than honest play
POWERUPS_PER_MATCH = 0.2       # assumed: share of matches in which a player buys one power-up (the coin sink); set per scenario
DAYS = 400
# -------------------------------------------------------------------------------------------


def match_xp(correct, won):  # owner-approved XP card: 20 finish + 5 per correct (no win XP since R185)
    return 20 + 5 * correct + (VERSUS_WIN_XP if won else 0)


def level_cost(n):  # XP from level n to n + 1 (owner-approved curve: level 2 needs 100, +25 per level)
    return 100 + 25 * (n - 1)


def mult(k, full, step, floor):  # share of match XP for the k-th match of the day
    return 1.0 if k <= full else max(floor, (1 - step) ** (k - full))


def load_samples():
    """(correct answers, versus win, coins earned) for every player of every recorded match."""
    out = []
    for p in sorted(SIM.glob("*.jsonl")):
        for line in p.open(encoding="utf-8"):
            m = json.loads(line)
            players = m.get("players") or []
            top = max((pl["points"] for pl in players), default=None)
            for pl in players:
                won = m["mode"].startswith("versus") and pl["points"] == top
                out.append((pl["correct"], won, pl["coins"]))
    assert out, f"no simulator records in {SIM}"
    return out


def run(per_day, rule, samples, levels=(10, 25, 50)):
    rng = random.Random(SEED)  # same draws for every rule, so rules compare cleanly
    xp, lvl, coins, reached, afford, earned_total, spent = 0.0, 1, 0, {}, {}, 0, 0
    for d in range(1, DAYS + 1):
        for k in range(1, per_day + 1):
            c, w, earned = rng.choice(samples)
            xp += match_xp(c, w) * mult(k, *rule) + (FIRST_MATCH_BONUS if k == 1 else 0)
            coins += earned  # coins reward correctness and are never reduced by the daily rule
            earned_total += earned
            if rng.random() < POWERUPS_PER_MATCH and coins >= PRICES["power-up"]:
                coins -= PRICES["power-up"]
                spent += PRICES["power-up"]
        while xp >= level_cost(lvl):
            xp -= level_cost(lvl)
            lvl += 1
            reward = COINS_PER_10TH_LEVEL if lvl % 10 == 0 else COINS_PER_LEVEL
            coins += reward
            earned_total += reward
            if lvl in levels:
                reached.setdefault(lvl, d)
        for name, price in PRICES.items():
            if name != "power-up" and coins >= price:
                afford.setdefault(name, d)  # first day the balance, after power-up spending, covers this price
    weeks = DAYS / 7
    return reached, afford, (earned_total / weeks, spent / weeks)


def main():
    samples = load_samples()
    typical = sorted(match_xp(c, w) for c, w, _ in samples)[len(samples) // 2]
    coins = sorted(e for _, _, e in samples)[len(samples) // 2]
    print(f"records {len(samples)}; typical match {typical} XP, {coins} coins")
    for rule in RULES:
        floor_xp = typical * rule[2]
        print(f"\nrule: full for {rule[0]}, -{rule[1]:.0%}/match, floor {rule[2]:.0%}: a floor match is {floor_xp:.0f} XP "
              f"= {floor_xp / level_cost(30):.1%} of a level near 30")
        res = {}
        for name, n in PROFILES.items():
            res[name], afford, (inc, out) = run(n, rule, samples)
            lv = ", ".join(f"L{k} day {v}" for k, v in sorted(res[name].items()))
            buy = ", ".join(f"{k} day {v}" for k, v in afford.items())
            print(f"  {name:15} {lv}\n  {'':15} first afford: {buy}\n  {'':15} coins per week: earned {inc:.0f}, spent on power-ups {out:.0f}, kept {inc - out:.0f}")
        g, r = res["grinder 50/day"].get(50), res["regular 10/day"].get(50)
        if g and r:
            print(f"  grinder vs regular to L50: {r / g:.2f}x faster")


if __name__ == "__main__":
    main()
