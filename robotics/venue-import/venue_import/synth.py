"""Synthetic venue scans with a known answer (S-SCAN plan 04 Task 8, spec SC-60..63). Not a site: everything written here carries the generator mark,
in the PLY header (`comment generator …`), in truth.json and in the draft manifest, so no revision built from it can pass for field evidence.

Points (metres, z up) are scattered every `spacing_m` on the floor and the ceiling, on the four vertical faces of the outline (0.1 m vertical step), on the
faces of every wall and obstacle within its height band, and on the top of every obstacle. Points whose plan position falls in a `hole` are dropped
(the unobserved regions). Gaussian noise `noise_m` on every coordinate from default_rng(seed). Then: mirror x (optional), stretch x/y, divide by
`metres_per_unit`, yaw about up, turn z onto `up_axis` (a proper rotation), tilt about x, add a fixed offset.

    python -B -E -s -m venue_import.synth scan --venue FILE --out DIR [--seed N] [--stretch-y F] [--mirror] [--tilt-deg F] [--ascii]
    python -B -E -s -m venue_import.synth marks --truth FILE --slice FILE --survey FILE --design FILE --out FILE
The drafts are sealed by the CLI's `seal` command, not here.
"""
import hashlib
import json
import os
import sys

import numpy as np

GENERATOR = "mekoniq-venue-synth@1"
DEFAULT_HOLES = ((7.4, 2.3, 2.0, 2.4), (2.4, 5.4, 0.15, 0.15))  # x, y, width, height (m): a large one over the serving spots of t-02 and t-04; one small cell ringed by floor
OFFSET = (3.1, -1.7, 0.6)  # scan units; any fixed value, so the scan origin is not the venue origin
VERTICAL_STEP_M = 0.1
AXES = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1), "-x": (-1, 0, 0), "-y": (0, -1, 0), "-z": (0, 0, -1)}


def _q(v):
    r = round(float(v), 6)
    return 0.0 if r == 0 else r


def _edge(a, b, step):
    a, b = np.asarray(a, dtype=np.float64), np.asarray(b, dtype=np.float64)
    n = max(1, int(round(np.linalg.norm(b - a) / step)))
    return a + np.outer(np.arange(n + 1) / n, b - a)


def _face(poly, lo, hi, step):
    """Points on the vertical faces of a closed polygon between heights lo and hi."""
    zs = np.arange(lo, hi + 1e-9, VERTICAL_STEP_M)
    xy = np.vstack([_edge(poly[i], poly[(i + 1) % len(poly)], step)[:-1] for i in range(len(poly))])
    return np.column_stack([np.repeat(xy, len(zs), axis=0), np.tile(zs, len(xy))])


def _area(poly, z, step):
    """Points on a horizontal grid of `step` inside the axis-aligned bounds of `poly` (every polygon here is a rectangle) at height z."""
    p = np.asarray(poly, dtype=np.float64)
    xs, ys = np.arange(p[:, 0].min(), p[:, 0].max() + 1e-9, step), np.arange(p[:, 1].min(), p[:, 1].max() + 1e-9, step)
    gx, gy = np.meshgrid(xs, ys)
    return np.column_stack([gx.ravel(), gy.ravel(), np.full(gx.size, z)])


def _matrix(metres_per_unit, up_axis, yaw_deg, tilt_deg, stretch, mirror):
    u = np.array(AXES[up_axis], dtype=np.float64)
    a = np.array([0.0, 1.0, 0.0]) if abs(u[0]) > 0.5 else np.array([1.0, 0.0, 0.0])
    R = np.column_stack([a, np.cross(u, a), u])
    y, t = np.radians(yaw_deg), np.radians(tilt_deg)
    Y = np.array([[np.cos(y), -np.sin(y), 0], [np.sin(y), np.cos(y), 0], [0, 0, 1]])
    T = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
    S = np.diag([stretch[0], stretch[1], 1.0]) / metres_per_unit
    M = np.diag([-1.0 if mirror else 1.0, 1.0, 1.0])
    return T @ R @ Y @ S @ M


def distances(venue):
    """(id, label, role, a, b, answers) of the six survey distances, in venue coordinates."""
    lv = venue["levels"][0]
    o, op, ob = lv["outline"], lv["openings"], lv["obstacles"]
    return [("d01", "south edge of the outline", "calibration", o[0], o[1], None), ("d02", "west edge of the outline", "calibration", o[3], o[0], None),
            ("c01", "east edge of the outline", "check", o[1], o[2], None), ("c02", f"opening {op[0]['id']}", "check", op[0]["segment"][0], op[0]["segment"][1], f"opening:{op[0]['id']}"),
            ("c03", f"{ob[0]['id']} to {ob[1]['id']}", "check", ob[0]["polygon"][1], ob[1]["polygon"][0], None), ("c04", "north edge of the outline", "check", o[2], o[3], None)]


def scan_xyz(truth, xyz):
    """Where plan points (metres) land in scan coordinates."""
    return np.asarray(xyz, dtype=np.float64) @ np.array(truth["matrix"]).T + np.array(truth["offset"])


def synth_scan(venue, out_dir, *, seed=7, metres_per_unit=2.37, up_axis="y", yaw_deg=30.0, tilt_deg=0.0, noise_m=0.004, spacing_m=0.025,
               holes=DEFAULT_HOLES, stretch=(1.0, 1.0), mirror=False, fmt="binary_little_endian", ceiling_m=2.7):
    """Writes scan.ply and truth.json into out_dir (created); returns the truth."""
    lv = venue["levels"][0]
    parts = [_area(lv["outline"], 0.0, spacing_m), _area(lv["outline"], ceiling_m, spacing_m), _face(lv["outline"], 0.0, ceiling_m, spacing_m)]
    for e in lv["walls"] + lv["obstacles"]:
        parts.append(_face(e["polygon"], max(e["heightBandM"][0], 0.0), min(e["heightBandM"][1], ceiling_m), spacing_m))
    for e in lv["obstacles"]:
        parts.append(_area(e["polygon"], e["heightBandM"][1], spacing_m))
    p = np.vstack(parts)
    keep = np.ones(len(p), dtype=bool)
    for x, y, w, h in holes:
        keep &= ~((p[:, 0] >= x) & (p[:, 0] <= x + w) & (p[:, 1] >= y) & (p[:, 1] <= y + h))
    p = p[keep] + np.random.default_rng(seed).normal(0.0, noise_m, (int(keep.sum()), 3))
    M = _matrix(metres_per_unit, up_axis, yaw_deg, tilt_deg, stretch, mirror)
    pts = p @ M.T + np.array(OFFSET)
    generator = f"{GENERATOR} seed={seed}"
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, "scan.ply")
    head = f"ply\nformat {fmt} 1.0\ncomment generator {generator}\nelement vertex {len(pts)}\nproperty double x\nproperty double y\nproperty double z\nend_header\n"
    with open(path, "wb") as f:
        f.write(head.encode())
        if fmt == "ascii":
            f.write("".join(f"{x!r} {y!r} {z!r}\n" for x, y, z in pts.tolist()).encode())
        else:
            pts.astype("<f8").tofile(f)
    raw = open(path, "rb").read()
    truth = {"generator": generator, "seed": seed, "matrix": M.tolist(), "offset": list(OFFSET), "metresPerUnit": metres_per_unit, "upAxis": up_axis, "yawDeg": yaw_deg,
             "tiltDeg": tilt_deg, "holes": [list(h) for h in holes], "stretch": list(stretch), "mirror": mirror, "noiseM": noise_m, "spacingM": spacing_m, "ceilingM": ceiling_m,
             "points": int(len(pts)), "file": {"path": "scan.ply", "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}, "venue": {"id": venue["id"], "revision": venue["revision"]},
             "endpoints": {i: [[_q(a[0]), _q(a[1])], [_q(b[0]), _q(b[1])]] for i, _, _, a, b, _ in distances(venue)}}
    with open(os.path.join(out_dir, "truth.json"), "w", encoding="utf-8") as f:
        f.write(json.dumps(truth, indent=1) + "\n")
    return truth


def survey_draft(venue, truth, *, accuracy_mm=2):
    """The survey set a person would have taped: true plan distances rounded to the millimetre; roles fixed before anything is fitted. Not sealed."""
    ds = []
    for i, label, role, _, _, answers in distances(venue):
        a, b = truth["endpoints"][i]
        ds.append({"id": i, "label": label, "valueM": round(float(np.hypot(b[0] - a[0], b[1] - a[1])), 3), "role": role, **({"answers": answers} if answers else {})})
    return {"schemaVersion": 1, "documentType": "survey-measurement-set", "id": f"{venue['id']}-synth-tape", "revision": 1, "supersedes": None,
            "instrument": {"kind": "synthetic", "model": GENERATOR, "statedAccuracyMm": accuracy_mm}, "operator": GENERATOR, "measuredAt": "2026-12-10", "distances": ds}


def manifest_draft(truth, *, capture_date="2026-12-10"):
    """The capture manifest of the synthetic scan, with the generator mark. Not sealed."""
    return {"schemaVersion": 1, "documentType": "venue-capture-manifest", "id": f"{truth['venue']['id']}-synth-{truth['seed']}", "form": "point_cloud", "files": [truth["file"]],
            "tool": {"name": GENERATOR, "version": "1", "licence": "MEKONIQ internal", "weightsLicence": "none (no model weights)"},
            "capture": {"device": "synthetic", "date": capture_date, "operator": GENERATOR},
            "declared": {"scale": "arbitrary", "upAxis": truth["upAxis"], "unit": "unitless"}, "generator": truth["generator"]}


def marks_draft(truth, slice_doc, survey, design_ref):
    """Marks from the known answer: every endpoint is the true plan point (z = 0) taken into the floor frame of the preview slice;
    the four anchors are the outline corners. Not sealed."""
    f = slice_doc["floor"]
    E, o = np.array([f["e1"], f["e2"]], dtype=np.float64), np.array(f["point"], dtype=np.float64)
    uv = lambda xy: [_q(v) for v in (scan_xyz(truth, [[xy[0], xy[1], 0.0]])[0] - o) @ E.T]
    ep = truth["endpoints"]
    corners = {"SW": ep["d01"][0], "SE": ep["d01"][1], "NE": ep["c04"][0], "NW": ep["c04"][1]}
    return {"schemaVersion": 1, "documentType": "venue-capture-marks", "id": f"{slice_doc['manifest']['id']}-marks", "revision": 1, "supersedes": None,
            "manifest": dict(slice_doc["manifest"]), "survey": {"id": survey["id"], "revision": survey["revision"], "digest": survey["digest"]}, "slice": {"digest": slice_doc["digest"]},
            "basedOn": {"id": design_ref["id"], "revision": design_ref["revision"], "digest": design_ref["digest"]},
            "pairs": [{"distanceId": d["id"], "a": uv(ep[d["id"]][0]), "b": uv(ep[d["id"]][1])} for d in survey["distances"]],
            "anchors": [{"id": k, "scan": uv(v), "venue": [_q(v[0]), _q(v[1])]} for k, v in corners.items()]}


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(prog="venue_import.synth")
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("scan")
    s.add_argument("--venue", required=True)
    s.add_argument("--out", required=True)
    s.add_argument("--seed", type=int, default=7)
    s.add_argument("--stretch-y", type=float, default=1.0)
    s.add_argument("--mirror", action="store_true")
    s.add_argument("--tilt-deg", type=float, default=0.0)
    s.add_argument("--ascii", action="store_true")
    m = sub.add_parser("marks")
    for k in ("--truth", "--slice", "--survey", "--design", "--out"):
        m.add_argument(k, required=True)
    a = ap.parse_args(argv)
    load = lambda p: json.loads(open(p, "rb").read())
    if a.cmd == "scan":
        if os.path.exists(a.out):
            print(f"REFUSED OUT_EXISTS {a.out}", file=sys.stderr)
            return 2
        venue = load(a.venue)
        t = synth_scan(venue, a.out, seed=a.seed, stretch=(1.0, a.stretch_y), mirror=a.mirror, tilt_deg=a.tilt_deg, fmt="ascii" if a.ascii else "binary_little_endian")
        for name, doc in (("manifest.draft.json", manifest_draft(t)), ("survey.draft.json", survey_draft(venue, t))):
            with open(os.path.join(a.out, name), "x", encoding="utf-8") as f:
                f.write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
        print(json.dumps({"out": a.out, "generator": t["generator"], "points": t["points"], "sha256": t["file"]["sha256"]}))
        return 0
    if os.path.exists(a.out):
        print(f"REFUSED OUT_EXISTS {a.out}", file=sys.stderr)
        return 2
    doc = marks_draft(load(a.truth), load(a.slice), load(a.survey), load(a.design))
    with open(a.out, "x", encoding="utf-8") as f:
        f.write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps({"out": a.out, "pairs": len(doc["pairs"]), "anchors": len(doc["anchors"])}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
