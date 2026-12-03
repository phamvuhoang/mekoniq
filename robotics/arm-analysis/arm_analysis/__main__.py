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
        import mujoco  # noqa: F401
        import pinocchio  # noqa: F401
    except ImportError as e:
        say(status="blocked", code="ARMKIN_IMPORT_FAILED", detail=str(e))
        return 2
    say(status="blocked", code="ARMKIN_COMPARISON_MISSING")
    return 2


if __name__ == "__main__":
    sys.exit(main())
