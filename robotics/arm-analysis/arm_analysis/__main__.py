"""usage: (cd robotics/arm-analysis && python -B -E -s -m arm_analysis oracle --input FILE --out FILE [--mutate armature|axis|payload])

One JSON line on stdout. Exit 0 pass, 1 mismatch or --mutate, 2 blocked or bad usage. Without pinocchio and mujoco it is blocked and writes nothing:
it never passes without running (TA-18). An existing --out is never overwritten.
"""
import argparse
import json
import sys
from pathlib import Path

MUTATIONS = ("armature", "axis", "payload")


def say(**doc):
    print(json.dumps(doc, sort_keys=True, separators=(",", ":")))


def main(argv=None):
    ap = argparse.ArgumentParser(prog="arm_analysis")
    sub = ap.add_subparsers(dest="command", required=True)
    oracle = sub.add_parser("oracle")
    oracle.add_argument("--input", required=True)
    oracle.add_argument("--out", required=True)
    oracle.add_argument("--mutate", choices=MUTATIONS)
    a = ap.parse_args(argv)
    if Path(a.out).exists():
        say(status="blocked", code="OUT_EXISTS")
        return 2
    try:
        from . import compare  # imports pinocchio and mujoco
    except ImportError as e:
        say(status="blocked", code="ARMKIN_IMPORT_FAILED", detail=str(e))
        return 2
    if a.mutate:
        say(status="blocked", code="ARMKIN_MUTATION_MISSING")
        return 2
    try:
        doc = json.loads(Path(a.input).read_bytes())
        compare.check_input(doc)
    except (OSError, ValueError, KeyError, TypeError, compare.InputMismatch) as e:
        say(status="blocked", code="ORACLE_INPUT_MISMATCH", detail=str(e))
        return 2
    result = compare.run(doc)
    with open(a.out, "xb") as f:
        f.write(compare.encode(result))
    worst = [f'{r["id"]}:{r["pair"]}' for r in result["quantities"] if not r["ok"]]
    say(status=result["conclusion"], out=a.out, failed=worst)
    return 0 if result["conclusion"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
