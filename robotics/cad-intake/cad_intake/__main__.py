"""usage: (cd robotics/cad-intake && python -B -E -s -m cad_intake measure --step FILE)

One JSON line on stdout, nothing written. Exit 0 the raw measure (without file, tool.lockSha256 and digest, which `lab-manufacturing.mjs measure` adds),
1 refused (CAD_STEP_UNREADABLE | CAD_STEP_NO_SOLID), 2 blocked (CAD_IMPORT_FAILED) or bad usage. The STEP file is untrusted: the caller bounds its size and this process's time.
"""
import argparse
import json
import os
import sys
from contextlib import contextmanager


@contextmanager
def quiet():
    """OpenCASCADE's C++ readers print to file descriptor 1; the one line there is ours."""
    sys.stdout.flush()
    keep = os.dup(1)
    os.dup2(2, 1)
    try:
        yield
    finally:
        os.dup2(keep, 1)
        os.close(keep)


def say(doc):
    sys.stdout.write(json.dumps(doc, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n")
    sys.stdout.flush()


def main(argv=None):
    ap = argparse.ArgumentParser(prog="cad_intake")
    sub = ap.add_subparsers(dest="command", required=True)
    sub.add_parser("measure").add_argument("--step", required=True)
    a = ap.parse_args(argv)
    try:
        with quiet():
            from . import measure  # imports cadquery and OpenCASCADE
    except ImportError as e:
        print(f"cad_intake: {e}", file=sys.stderr)
        say({"status": "blocked", "code": "CAD_IMPORT_FAILED"})
        return 2
    try:
        with quiet():
            result = measure.measure(a.step)
    except measure.Refused as e:
        say({"status": "refused", "code": e.code})
        return 1
    say(result)
    return 0


if __name__ == "__main__":
    sys.exit(main())
