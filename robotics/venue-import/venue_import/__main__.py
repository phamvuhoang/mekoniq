"""usage: (cd robotics/venue-import && python -B -E -s -m venue_import) <file.ifc> --out model.json --id ID --name NAME [--revision 1] [--storey NAME] [--cut-height 1.0]

Exit 0 with the model written; exit 2 when the model carries a blocking issue (still written, so the reasons can be read); exit 1 on usage errors.
"""
import argparse
import hashlib
import json
import sys
from pathlib import Path

from .ifc import Importer

LOCK = Path(__file__).resolve().parent.parent / "requirements.lock"


def main(argv=None):
    ap = argparse.ArgumentParser(prog="venue_import")
    ap.add_argument("ifc")
    ap.add_argument("--out", required=True)
    ap.add_argument("--id", required=True)
    ap.add_argument("--name", required=True)
    ap.add_argument("--revision", type=int, default=1)
    ap.add_argument("--storey")
    ap.add_argument("--cut-height", type=float, default=1.0)
    a = ap.parse_args(argv)
    out = Path(a.out)
    if out.exists():
        print(f"OUT_EXISTS {out}", file=sys.stderr)
        return 1
    doc = Importer(a.ifc, hashlib.sha256(LOCK.read_bytes()).hexdigest()).run(a.id, a.name, a.revision, a.storey, a.cut_height)
    out.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    blocking = [i for i in doc["issues"] if i["severity"] == "blocking"]
    print(json.dumps({"out": str(out), "digest": doc["digest"], "blocking": sorted({i["code"] for i in blocking}), "warnings": sorted({i["code"] for i in doc["issues"] if i["severity"] == "warning"})}))
    return 2 if blocking else 0


if __name__ == "__main__":
    sys.exit(main())
