"""Venue capture intake (S-SCAN, plan 04 phase B): an engineer-machine tool that reads a scan, fits its floor and cuts it into a three-state grid.

A scan is never a measurement. Everything this writes is in scan units or, after the TypeScript fit, in the design frame; the scale and the error band
come from the hand-measured survey set, never from here. Cells nobody observed stay unknown: no step fills them, merges them away or simplifies over them.
Every threshold is assumed and is printed into the slice document. No dependency beyond numpy, shapely and rfc8785 (the locked .venv-spatial).
Run as `python -B -E -s -m venue_import.capture …` with the cwd at robotics/venue-import. Refusals are CaptureError(code, detail); main prints
`REFUSED <code> <detail>` on stderr and returns 2.
"""
import json
import os

import numpy as np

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
