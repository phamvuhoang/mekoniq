"""Venue capture intake (S-SCAN, plan 04 phase B): an engineer-machine tool that reads a scan, fits its floor and cuts it into a three-state grid.

A scan is never a measurement. Everything this writes is in scan units or, after the TypeScript fit, in the design frame; the scale and the error band
come from the hand-measured survey set, never from here. Cells nobody observed stay unknown: no step fills them, merges them away or simplifies over them.
Every threshold is assumed and is printed into the slice document. No dependency beyond numpy, shapely and rfc8785 (the locked .venv-spatial).
Run as `python -B -E -s -m venue_import.capture …` with the cwd at robotics/venue-import. Refusals are CaptureError(code, detail); main prints
`REFUSED <code> <detail>` on stderr and returns 2.
"""
import hashlib
import json
import os
import struct
import sys
import zlib

import numpy as np
import rfc8785

TOOL = {"name": "mekoniq-venue-capture", "version": "1"}
MAX_BYTES, MAX_POINTS_BINARY, MAX_POINTS_ASCII, MAX_HEADER_BYTES = 1 << 30, 20_000_000, 2_000_000, 65536
DOWNSAMPLE = "giảm mẫu ở ngoài rồi niêm phong lại manifest (downsample outside the product, then seal the manifest again)"
_SCALAR = {"char": "i1", "int8": "i1", "uchar": "u1", "uint8": "u1", "short": "i2", "int16": "i2", "ushort": "u2", "uint16": "u2",
           "int": "i4", "int32": "i4", "uint": "u4", "uint32": "u4", "float": "f4", "float32": "f4", "double": "f8", "float64": "f8"}


class CaptureError(Exception):
    def __init__(self, code, detail=""):
        super().__init__(f"{code} {detail}")
        self.code, self.detail = code, detail


def _header(path):
    """Parses the PLY header from the first MAX_HEADER_BYTES: (format, vertex count, [(name, dtype)], generator, header bytes, header lines)."""
    with open(path, "rb") as f:
        head = f.read(MAX_HEADER_BYTES)
    if not (head.startswith(b"ply\n") or head.startswith(b"ply\r\n")):
        raise CaptureError("CAPTURE_PLY_INVALID", "the file does not start with a `ply` line")
    end = -1
    for mark in (b"\nend_header\n", b"\nend_header\r\n"):
        i = head.find(mark)
        if i >= 0 and (end < 0 or i < end):
            end, size = i, i + len(mark)
    if end < 0:
        raise CaptureError("CAPTURE_PLY_INVALID", f"no end_header within the first {MAX_HEADER_BYTES} bytes")
    lines = [ln.strip() for ln in head[:size].decode("ascii", "replace").replace("\r", "").split("\n") if ln.strip()]
    fmt, generator, elements = None, None, []
    for ln in lines[1:]:
        w = ln.split()
        if w[0] == "format":
            fmt = w[1] if len(w) > 1 else None
        elif w[0] == "comment" and len(w) > 2 and w[1] == "generator":
            generator = ln.split(None, 2)[2]
        elif w[0] == "element" and len(w) == 3:
            elements.append({"name": w[1], "count": w[2], "props": []})
        elif w[0] == "property" and elements:
            elements[-1]["props"].append(w[1:])
    if fmt == "binary_big_endian":
        raise CaptureError("CAPTURE_PLY_UNSUPPORTED", "binary_big_endian is not read; convert to binary_little_endian or ascii outside the product")
    if fmt not in ("ascii", "binary_little_endian"):
        raise CaptureError("CAPTURE_PLY_INVALID", f"unknown format {fmt!r}")
    names = [e["name"] for e in elements]
    if "vertex" not in names:
        raise CaptureError("CAPTURE_PLY_INVALID", "no vertex element")
    if names[0] != "vertex":
        raise CaptureError("CAPTURE_PLY_UNSUPPORTED", "the vertex element must be the first element")
    v = elements[0]
    if not v["count"].isdigit():
        raise CaptureError("CAPTURE_PLY_INVALID", f"vertex count {v['count']!r} is not a number")
    props = []
    for p in v["props"]:
        if p[0] == "list":
            raise CaptureError("CAPTURE_PLY_UNSUPPORTED", f"list property {p[-1]} in the vertex element")
        if len(p) != 2 or p[0] not in _SCALAR:
            raise CaptureError("CAPTURE_PLY_INVALID", f"vertex property {' '.join(p)!r} is not a known scalar")
        props.append((p[1], _SCALAR[p[0]]))
    kinds = dict(props)
    for axis in "xyz":
        if kinds.get(axis) not in ("f4", "f8"):
            raise CaptureError("CAPTURE_PLY_INVALID", f"vertex property {axis} is missing or is not float/double")
    return fmt, int(v["count"]), props, generator, size, head[:size].count(b"\n")


def read_ply(path):
    """(N, 3) float64 points and {format, points, droppedNonFinite, generator}. Ceilings are decided from the header and the file size before the body is read."""
    size = os.path.getsize(path)
    if size > MAX_BYTES:
        raise CaptureError("CAPTURE_FILE_TOO_LARGE", f"{size} bytes is above the {MAX_BYTES} byte ceiling; {DOWNSAMPLE}")
    fmt, n, props, generator, head_bytes, head_lines = _header(path)
    limit = MAX_POINTS_ASCII if fmt == "ascii" else MAX_POINTS_BINARY
    if n > limit:
        raise CaptureError("CAPTURE_POINTS_ABOVE_LIMIT", f"{n} points ({fmt}) is above the {limit} point ceiling; {DOWNSAMPLE}")
    names = [p[0] for p in props]
    if fmt == "binary_little_endian":
        dt = np.dtype([(name, "<" + kind) for name, kind in props])
        if size - head_bytes < n * dt.itemsize:
            raise CaptureError("CAPTURE_PLY_INVALID", f"the body is shorter than {n} declared points")
        body = np.memmap(path, dtype=dt, mode="r", offset=head_bytes, shape=(n,)) if n else np.zeros(0, dtype=dt)
        pts = np.column_stack([np.asarray(body[a], dtype=np.float64) for a in "xyz"]) if n else np.zeros((0, 3))
        del body
    else:
        try:
            pts = np.loadtxt(path, dtype=np.float64, skiprows=head_lines, max_rows=n, usecols=[names.index(a) for a in "xyz"], ndmin=2, comments=None) if n else np.zeros((0, 3))
        except ValueError as e:
            raise CaptureError("CAPTURE_PLY_INVALID", f"ascii body: {e}") from None
        if len(pts) < n:
            raise CaptureError("CAPTURE_PLY_INVALID", f"the body is shorter than {n} declared points")
    ok = np.isfinite(pts).all(axis=1)
    pts = np.ascontiguousarray(pts[ok])
    if not len(pts):
        raise CaptureError("CAPTURE_PLY_EMPTY", "no point with finite coordinates")
    return pts, {"format": fmt, "points": int(n), "droppedNonFinite": int((~ok).sum()), "generator": generator}


def read_parametric(path):
    """The parsed parametric capture; its schema is checked on the TypeScript side."""
    size = os.path.getsize(path)
    if size > MAX_BYTES:
        raise CaptureError("CAPTURE_FILE_TOO_LARGE", f"{size} bytes is above the {MAX_BYTES} byte ceiling; {DOWNSAMPLE}")
    try:
        doc = json.loads(open(path, "rb").read())
    except ValueError as e:
        raise CaptureError("CAPTURE_PARAMETRIC_INVALID", f"not JSON: {e}") from None
    if not isinstance(doc, dict) or doc.get("documentType") != "venue-capture-parametric":
        raise CaptureError("CAPTURE_PARAMETRIC_INVALID", "documentType is not venue-capture-parametric")
    return doc


# ---- floor (Task 6, P10) -------------------------------------------------------------------------------------------------------------------------
FLOOR_PERCENTILE, FLOOR_TILT_MAX_DEG, FLOOR_RESIDUAL_MAX_RATIO, FLOOR_SPREAD_MIN_RATIO = 5.0, 3.0, 0.01, 0.05
AXES = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1), "-x": (-1, 0, 0), "-y": (0, -1, 0), "-z": (0, 0, -1)}


def q9(v):
    r = round(float(v), 9)
    return 0.0 if r == 0 else r


def fit_floor(points, up_axis):
    """Plane through the points below the 5th height percentile (SVD), one MAD outlier pass, refit. Refuses a floor that is not a plane
    (CAPTURE_FLOOR_NOT_FOUND) or that tilts more than FLOOR_TILT_MAX_DEG from the declared up axis (CAPTURE_UP_AXIS_MISMATCH)."""
    up = np.array(AXES[up_axis], dtype=np.float64)
    h = points @ up
    cand = points[h <= np.percentile(h, FLOOR_PERCENTILE)]
    for _ in range(2):  # fit, drop outliers, fit again once
        if len(cand) < 3:
            raise CaptureError("CAPTURE_FLOOR_NOT_FOUND", "fewer than 3 floor candidate points")
        c = cand.mean(axis=0)
        _, s, vt = np.linalg.svd(cand - c, full_matrices=False)
        n = vt[2] if vt[2] @ up > 0 else -vt[2]
        r = (cand - c) @ n
        mad = np.median(np.abs(r - np.median(r)))
        cand = cand[np.abs(r) <= max(3 * 1.4826 * mad, 1e-12)]
    diag = float(np.linalg.norm(points.max(axis=0) - points.min(axis=0)))
    rms = float(np.sqrt(np.mean(r * r)))
    if s[0] <= 0 or s[1] / s[0] < FLOOR_SPREAD_MIN_RATIO or rms > FLOOR_RESIDUAL_MAX_RATIO * diag:
        raise CaptureError("CAPTURE_FLOOR_NOT_FOUND", f"the lowest points are not a plane (spread {s[1] / max(s[0], 1e-300):.4f}, rms {rms:.6g}, diagonal {diag:.6g})")
    tilt = float(np.degrees(np.arccos(np.clip(n @ up, -1, 1))))
    if tilt > FLOOR_TILT_MAX_DEG:
        raise CaptureError("CAPTURE_UP_AXIS_MISMATCH", f"{tilt:.2f} deg between the floor normal and the declared up axis {up_axis} (limit {FLOOR_TILT_MAX_DEG} deg, assumed)")
    axis = next(a for a in np.eye(3) if abs(a @ n) < np.cos(np.radians(45)))
    e1 = axis - (axis @ n) * n
    e1 /= np.linalg.norm(e1)
    e2 = np.cross(n, e1)
    return {"point": [q9(v) for v in c], "normal": [q9(v) for v in n], "e1": [q9(v) for v in e1], "e2": [q9(v) for v in e2], "tiltDeg": q9(tilt),
            "residualRms": q9(rms), "floorTol": q9(max(3 * 1.4826 * mad, 0.002 * diag))}


def to_floor_frame(points, floor):
    """(N, 3): u, v along e1, e2 and h along the normal, in scan units, origin at floor["point"]."""
    E = np.array([floor["e1"], floor["e2"], floor["normal"]], dtype=np.float64)
    return (np.asarray(points, dtype=np.float64) - np.array(floor["point"], dtype=np.float64)) @ E.T


# ---- grid, PNG, preview slice (Task 7, P8/P9/P15) ------------------------------------------------------------------------------------------------
UNKNOWN, FREE, OCCUPIED = 0, 1, 2
OCCUPIED_MIN_POINTS, FLOOR_MIN_POINTS, PREVIEW_LONG_PX, PREVIEW_BAND_RATIO = 3, 1, 1024, 0.5
_PIXEL = np.array([[205, 0], [254, 255], [0, 255]], dtype=np.uint8)  # grey, alpha by state: unknown is transparent so the Lab's hatch shows through
LOCK_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "requirements.lock")


def grid_states(uvh, origin, cell, nx, ny, band, floor_tol):
    """(ny, nx) uint8 states, row 0 at the smallest v, and counts {floor, inBand, outsideGrid} over the points inside the grid.
    Occupied: >= OCCUPIED_MIN_POINTS points with band[0] < h <= band[1]. Free: not occupied and >= FLOOR_MIN_POINTS points with |h| <= floor_tol.
    Everything else is unknown, and no later step changes an unknown cell."""
    i = np.floor((uvh[:, 0] - origin[0]) / cell)
    j = np.floor((uvh[:, 1] - origin[1]) / cell)
    inside = (i >= 0) & (i < nx) & (j >= 0) & (j < ny)
    k = (j[inside] * nx + i[inside]).astype(np.int64)
    h = uvh[inside, 2]
    is_floor, in_band = np.abs(h) <= floor_tol, (h > band[0]) & (h <= band[1])
    occ = np.bincount(k[in_band], minlength=nx * ny) >= OCCUPIED_MIN_POINTS
    flo = np.bincount(k[is_floor], minlength=nx * ny) >= FLOOR_MIN_POINTS
    s = np.full(nx * ny, UNKNOWN, dtype=np.uint8)
    s[flo] = FREE
    s[occ] = OCCUPIED
    return s.reshape(ny, nx), {"floor": int(is_floor.sum()), "inBand": int(in_band.sum()), "outsideGrid": int((~inside).sum())}


def _chunk(kind, data):
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def write_png(path, states):
    """8-bit grey + alpha; the first line of the file is the row with the largest v. Occupied (0, 255), free (254, 255), unknown (205, 0)."""
    ny, nx = states.shape
    px = _PIXEL[states[::-1]].reshape(ny, nx * 2)
    raw = np.hstack([np.zeros((ny, 1), dtype=np.uint8), px]).tobytes()
    open(path, "wb").write(b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", struct.pack(">IIBBBBB", nx, ny, 8, 4, 0, 0, 0)) + _chunk(b"IDAT", zlib.compress(raw, 9)) + _chunk(b"IEND", b""))


def seal(doc):
    body = {k: v for k, v in doc.items() if k != "digest"}
    return {**body, "digest": hashlib.sha256(rfc8785.dumps(body)).hexdigest()}


def _sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def load_capture(manifest_path, files_dir):
    """The manifest (its digest rechecked) and the path of its data file (re-hashed): the TypeScript intake checks the same, this keeps the tool honest alone."""
    try:
        m = json.loads(open(manifest_path, "rb").read())
    except (OSError, ValueError) as e:
        raise CaptureError("CAPTURE_MANIFEST_INVALID", f"manifest: {e}") from None
    if not isinstance(m, dict) or m.get("documentType") != "venue-capture-manifest" or m.get("digest") != seal(m)["digest"]:
        raise CaptureError("CAPTURE_MANIFEST_INVALID", "not a sealed venue-capture-manifest")
    want = ".ply" if m.get("form") == "point_cloud" else ".json"
    f = next((f for f in m.get("files", []) if str(f.get("path", "")).lower().endswith(want)), None)
    if f is None:
        raise CaptureError("CAPTURE_MANIFEST_INVALID", f"no {want} file in a {m.get('form')} manifest")
    base = os.path.realpath(files_dir)
    path = os.path.realpath(os.path.join(base, f["path"]))
    if not path.startswith(base + os.sep):
        raise CaptureError("CAPTURE_MANIFEST_INVALID", f"file path {f['path']!r} leaves the capture folder")
    if not os.path.isfile(path):
        raise CaptureError("CAPTURE_FILE_MISSING", f["path"])
    size = os.path.getsize(path)
    if size > MAX_BYTES:
        raise CaptureError("CAPTURE_FILE_TOO_LARGE", f"{size} bytes is above the {MAX_BYTES} byte ceiling; {DOWNSAMPLE}")
    if size != f["bytes"] or _sha256_file(path) != f["sha256"]:
        raise CaptureError("CAPTURE_FILE_HASH_MISMATCH", f["path"])
    return m, path


def _write_slice(out_dir, stem, doc, states):
    png, js = os.path.join(out_dir, stem + ".png"), os.path.join(out_dir, stem + ".json")
    for p in (png, js):
        if os.path.exists(p):
            raise CaptureError("OUT_EXISTS", p)
    os.makedirs(out_dir, exist_ok=True)
    write_png(png, states)
    raw = open(png, "rb").read()
    doc["image"] = {"path": stem + ".png", "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw), "widthPx": int(states.shape[1]), "heightPx": int(states.shape[0])}
    doc["cells"] = {"occupied": int((states == OCCUPIED).sum()), "free": int((states == FREE).sum()), "unknown": int((states == UNKNOWN).sum())}
    doc = seal(doc)
    with open(js, "x", encoding="utf-8") as f:
        f.write(json.dumps(doc, indent=1, ensure_ascii=False) + "\n")
    return doc


def _preview_grid(lo, hi):
    """origin = the low corner and cell = long side / (PX - 0.5), both unrounded (JSON keeps a float exactly), so the long side is
    floor(PX - 0.5) + 1 = PREVIEW_LONG_PX cells in any scan unit and every point, the extremes included, lands inside. q9 is not used here: it made
    the size depend on the unit (1026 or 1021 cells for a 0.0002 or 0.0001 long side). An extent with no positive finite long side is refused."""
    origin = [float(lo[0]), float(lo[1])]
    span = max(float(hi[0]) - origin[0], float(hi[1]) - origin[1])
    cell = span / (PREVIEW_LONG_PX - 0.5) if np.isfinite([*lo[:2], *hi[:2]]).all() else 0.0
    if not (np.isfinite(cell) and cell > 0):
        raise CaptureError("CAPTURE_EXTENT_DEGENERATE", f"scan extent {lo} .. {hi} has no positive finite long side")
    return origin, cell, int(np.floor((hi[0] - origin[0]) / cell)) + 1, int(np.floor((hi[1] - origin[1]) / cell)) + 1


def _parametric_states(doc, origin, cell, nx, ny):
    from shapely import contains_xy
    from shapely.affinity import rotate
    from shapely.geometry import LineString, box
    from shapely.ops import unary_union
    xs, ys = np.meshgrid(origin[0] + (np.arange(nx) + 0.5) * cell, origin[1] + (np.arange(ny) + 0.5) * cell)
    s = np.full((ny, nx), UNKNOWN, dtype=np.uint8)
    walls = [LineString([w["a"], w["b"]]).buffer(w["thickness"] / 2, cap_style="flat") for w in doc.get("walls", [])]
    objs = [rotate(box(o["center"][0] - o["size"][0] / 2, o["center"][1] - o["size"][1] / 2, o["center"][0] + o["size"][0] / 2, o["center"][1] + o["size"][1] / 2), o["yawRad"], use_radians=True).exterior.buffer(cell / 2)
            for o in doc.get("objects", [])]
    gaps = [LineString([o["a"], o["b"]]).buffer(cell / 2, cap_style="flat") for o in doc.get("openings", [])]
    for geoms, state in ((walls, OCCUPIED), (gaps, FREE), (objs, OCCUPIED)):
        if geoms:
            s[contains_xy(unary_union(geoms), xs, ys)] = state
    return s


def _parametric_extent(doc):
    pts = [p for w in doc.get("walls", []) for p in (w["a"], w["b"])] + [p for o in doc.get("openings", []) for p in (o["a"], o["b"])]
    for o in doc.get("objects", []):
        r = float(np.hypot(*o["size"])) / 2
        pts += [[o["center"][0] - r, o["center"][1] - r], [o["center"][0] + r, o["center"][1] + r]]
    if not pts:
        raise CaptureError("CAPTURE_PARAMETRIC_INVALID", "no wall, opening or object")
    a = np.array(pts, dtype=np.float64)
    pad = max((w["thickness"] for w in doc.get("walls", [])), default=0.0)
    return a.min(axis=0) - pad, a.max(axis=0) + pad


def _base_doc(m, pass_, lock_digest, generator):
    return {"schemaVersion": 1, "documentType": "venue-capture-slice", "pass": pass_, "manifest": {"id": m["id"], "digest": m["digest"]}, "form": m["form"],
            "thresholds": {"occupiedMinPoints": OCCUPIED_MIN_POINTS, "floorMinPoints": FLOOR_MIN_POINTS}, "transform": None, "coverage": None, "occupiedRuns": None,
            "generator": generator, "tool": {**TOOL, "lockDigest": lock_digest}}


def run_preview(manifest_path, files_dir, out_dir, lock_digest):
    """Preview pass (P8): scan units, long side 1024 cells, band from the floor tolerance to half the 99.5th height percentile. Writes slice-preview.{json,png}."""
    m, path = load_capture(manifest_path, files_dir)
    if m["form"] == "parametric":
        p = read_parametric(path)
        lo, hi = _parametric_extent(p)
        origin, cell, nx, ny = _preview_grid(lo, hi)
        bands = [b for k in ("walls", "objects") for e in p.get(k, []) for b in e["heightBand"]]
        doc = _base_doc(m, "preview", lock_digest, p.get("generator") or m.get("generator"))
        doc.update(grid={"unitsPerPx": cell, "unit": "scan", "origin": origin}, floor=None,
                   band={"low": q9(min(bands, default=0.0)), "high": q9(max(bands, default=0.0)), "unit": "scan", "rule": "parametric"},
                   counts={"points": 0, "floor": 0, "inBand": 0, "droppedNonFinite": 0, "outsideGrid": 0})
        return _write_slice(out_dir, "slice-preview", doc, _parametric_states(p, origin, cell, nx, ny))
    pts, info = read_ply(path)
    floor = fit_floor(pts, m["declared"]["upAxis"])
    uvh = to_floor_frame(pts, floor)
    lo, hi = uvh[:, :2].min(axis=0), uvh[:, :2].max(axis=0)
    origin, cell, nx, ny = _preview_grid(lo, hi)
    band = (floor["floorTol"], q9(PREVIEW_BAND_RATIO * np.percentile(uvh[:, 2], 99.5)))
    states, counts = grid_states(uvh, origin, cell, nx, ny, band, floor["floorTol"])
    doc = _base_doc(m, "preview", lock_digest, info["generator"] or m.get("generator"))
    doc.update(grid={"unitsPerPx": cell, "unit": "scan", "origin": origin}, floor=floor, band={"low": band[0], "high": band[1], "unit": "scan", "rule": "relative_half_height"},
               counts={"points": info["points"], "droppedNonFinite": info["droppedNonFinite"], **counts})
    return _write_slice(out_dir, "slice-preview", doc, states)


# ---- final slice and coverage (Task 9, P8/P14) ---------------------------------------------------------------------------------------------------
FLOOR_TOL_M, BAND_MARGIN_M, CELL_M_RANGE = 0.03, 0.10, (0.05, 0.25)
MAX_COVERAGE_VERTICES, MAX_REGIONS, MAX_HOLES, MAX_RING = 20_000, 64, 256, 2000
FRAGMENTED = "bản quét quá thưa so với cỡ ô; quét dày hơn hoặc chạy lại với --cell-m lớn hơn (the scan is too sparse for the cell size; scan denser or run again with a larger --cell-m)"


def _runs(mask):
    """[row, first column, length] of every run of True, row by row."""
    out = []
    for r, row in enumerate(mask):
        d = np.diff(np.concatenate([[0], row.astype(np.int8), [0]]))
        out += [[r, int(a), int(b - a)] for a, b in zip(np.nonzero(d == 1)[0], np.nonzero(d == -1)[0])]
    return out


def occupied_runs(states):
    return _runs(states == OCCUPIED)


def _ring(coords):
    return [[q(x), q(y)] for x, y in list(coords)[:-1]]


def q(v):
    r = round(float(v), 6)
    return 0.0 if r == 0 else r


def coverage_regions(states, cell, origin=(0.0, 0.0)):
    """Observed cells (free or occupied) merged, shrunk by one cell, then simplified by half a cell (P14): the result always lies inside the observed cells,
    and an unknown cell anywhere, even one ringed by floor, stays outside it. Counter-clockwise outer rings, open (no repeated first vertex), six decimals."""
    from shapely.geometry import box
    from shapely.geometry.polygon import orient
    from shapely.ops import unary_union
    boxes = [box(origin[0] + c0 * cell, origin[1] + r * cell, origin[0] + (c0 + n) * cell, origin[1] + (r + 1) * cell) for r, c0, n in _runs(states != UNKNOWN)]
    if not boxes:
        return []
    g = unary_union(boxes).buffer(-cell, join_style="mitre").simplify(cell / 2, preserve_topology=True)
    parts = [orient(p, 1.0) for p in getattr(g, "geoms", [g]) if p.geom_type == "Polygon" and p.area >= 4 * cell * cell]
    parts.sort(key=lambda p: (-round(p.area, 9), p.bounds))
    regions = [{"outer": _ring(p.exterior.coords), "holes": [_ring(h.coords) for h in p.interiors]} for p in parts]
    rings = [r["outer"] for r in regions] + [h for r in regions for h in r["holes"]]
    if len(regions) > MAX_REGIONS or any(len(r["holes"]) > MAX_HOLES for r in regions) or any(len(x) > MAX_RING for x in rings) or sum(map(len, rings)) > MAX_COVERAGE_VERTICES:
        raise CaptureError("CAPTURE_COVERAGE_TOO_FRAGMENTED", f"{len(regions)} regions, {sum(len(r['holes']) for r in regions)} holes, {sum(map(len, rings))} vertices; {FRAGMENTED}")
    return regions


def run_final(manifest_path, files_dir, out_dir, lock_digest, *, preview, scale, rotation_rad, translation, outline_size, band_m, cell_m=0.05):
    """Final pass (P8): the scan refitted on the floor of the preview, taken into the design frame by the TypeScript fit (x, y = scale · R · (u, v) + t,
    h = scale · h), cut on a metric grid from (0, 0) over the outline size, band (FLOOR_TOL_M, robot top + BAND_MARGIN_M]. Writes slice-final.{json,png}."""
    if not CELL_M_RANGE[0] <= cell_m <= CELL_M_RANGE[1]:
        raise CaptureError("CAPTURE_CELL_OUT_OF_RANGE", f"--cell-m {cell_m} is outside {CELL_M_RANGE[0]}..{CELL_M_RANGE[1]} m")
    m, path = load_capture(manifest_path, files_dir)
    if m["form"] != "point_cloud":
        raise CaptureError("CAPTURE_FORM_HAS_NO_SLICE", "a parametric capture is converted, not sliced")
    if preview.get("manifest") != {"id": m["id"], "digest": m["digest"]} or preview.get("pass") != "preview" or not preview.get("floor"):
        raise CaptureError("CAPTURE_PREVIEW_MISMATCH", "the preview slice was not cut from this manifest")
    pts, info = read_ply(path)
    floor = fit_floor(pts, m["declared"]["upAxis"])
    old = preview["floor"]
    if any(abs(a - b) > 1e-9 for k in floor for a, b in zip(np.atleast_1d(floor[k]), np.atleast_1d(old[k]))):
        raise CaptureError("CAPTURE_FLOOR_FRAME_CHANGED", "the floor refitted on this file differs from the floor of the preview the marks were made on")
    uvh = to_floor_frame(pts, old)
    c, s = np.cos(rotation_rad), np.sin(rotation_rad)
    xyh = np.column_stack([scale * (c * uvh[:, 0] - s * uvh[:, 1]) + translation[0], scale * (s * uvh[:, 0] + c * uvh[:, 1]) + translation[1], scale * uvh[:, 2]])
    W, H = outline_size
    nx, ny = int(np.ceil(W / cell_m - 1e-9)), int(np.ceil(H / cell_m - 1e-9))
    band = (FLOOR_TOL_M, q9(band_m[1] + BAND_MARGIN_M))
    states, counts = grid_states(xyh, (0.0, 0.0), cell_m, nx, ny, band, FLOOR_TOL_M)
    regions = coverage_regions(states, cell_m)
    from shapely.geometry import Polygon
    doc = _base_doc(m, "final", lock_digest, info["generator"] or m.get("generator"))
    doc.update(grid={"unitsPerPx": q9(cell_m), "unit": "m", "origin": [0.0, 0.0]}, floor=old, band={"low": band[0], "high": band[1], "unit": "m", "rule": "robot_band_plus_margin"},
               counts={"points": info["points"], "droppedNonFinite": info["droppedNonFinite"], **counts},
               transform={"scale": q9(scale), "rotationRad": q9(rotation_rad), "translationM": [q(translation[0]), q(translation[1])]},
               coverage={"cellM": q9(cell_m), "regions": regions, "observedAreaM2": q(sum(Polygon(r["outer"], r["holes"]).area for r in regions)), "outlineAreaM2": q(W * H)},
               occupiedRuns=occupied_runs(states))
    return _write_slice(out_dir, "slice-final", doc, states)


def main(argv=None):
    """python -B -E -s -m venue_import.capture preview --manifest M --dir D --out DIR [--lock-digest HEX]
       python -B -E -s -m venue_import.capture final --manifest M --dir D --preview FILE --transform S,THETA,TX,TY --outline-size W,H --band-m LO,HI [--cell-m 0.05] --out DIR"""
    import argparse

    def nums(n):
        def parse(v):
            x = [float(t) for t in v.split(",")]
            if len(x) != n:
                raise argparse.ArgumentTypeError(f"{n} comma-separated numbers")
            return x
        return parse
    ap = argparse.ArgumentParser(prog="venue_import.capture")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name in ("preview", "final"):
        p = sub.add_parser(name)
        for a in ("--manifest", "--dir", "--out"):
            p.add_argument(a, required=True)
        p.add_argument("--lock-digest")
    fp = sub.choices["final"]
    fp.add_argument("--preview", required=True)
    fp.add_argument("--transform", required=True, type=nums(4))
    fp.add_argument("--outline-size", required=True, type=nums(2))
    fp.add_argument("--band-m", required=True, type=nums(2))
    fp.add_argument("--cell-m", type=float, default=0.05)
    a = ap.parse_args(argv)
    lock = a.lock_digest or _sha256_file(LOCK_PATH)
    try:
        if a.cmd == "preview":
            doc = run_preview(a.manifest, a.dir, a.out, lock)
        else:
            try:
                preview = json.loads(open(a.preview, "rb").read())
            except (OSError, ValueError) as e:
                raise CaptureError("CAPTURE_PREVIEW_MISMATCH", f"preview: {e}") from None
            s, th, tx, ty = a.transform
            doc = run_final(a.manifest, a.dir, a.out, lock, preview=preview, scale=s, rotation_rad=th, translation=(tx, ty), outline_size=a.outline_size, band_m=a.band_m, cell_m=a.cell_m)
    except CaptureError as e:
        print(f"REFUSED {e.code} {e.detail}", file=sys.stderr)
        return 2
    print(json.dumps({"out": a.out, "pass": doc["pass"], "digest": doc["digest"], "cells": doc["cells"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
