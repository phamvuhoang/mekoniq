"""Helpers shared by the S-SCAN capture tests (plan 04 Tasks 5-7): a PLY writer for every variant the reader must accept or refuse, and a small room. numpy only."""
import struct

import numpy as np


def write_ply(path, pts, fmt="binary_little_endian", coord="float", extra=False, crlf=False, face=False, comment=None, declared=None):
    """coord: float | double. extra: uchar red/green/blue between x and y, float nx/ny/nz after z. face: one `element face` with a list property after the vertices.
    declared: the vertex count written in the header (default len(pts))."""
    pts = np.asarray(pts, dtype=np.float64)
    eol = "\r\n" if crlf else "\n"
    props = [("x", coord)] + ([("red", "uchar"), ("green", "uchar"), ("blue", "uchar")] if extra else []) + [("y", coord), ("z", coord)] + ([("nx", "float"), ("ny", "float"), ("nz", "float")] if extra else [])
    head = ["ply", f"format {fmt} 1.0"] + ([f"comment {comment}"] if comment else []) + [f"element vertex {len(pts) if declared is None else declared}"] + [f"property {t} {n}" for n, t in props]
    head += ["element face 1", "property list uchar int vertex_indices"] if face else []
    head += ["end_header"]
    out = bytearray(eol.join(head).encode() + eol.encode())
    vals = lambda p: {"x": p[0], "y": p[1], "z": p[2], "red": 10, "green": 20, "blue": 30, "nx": 0.0, "ny": 0.0, "nz": 1.0}
    if fmt == "ascii":
        for p in pts:
            v = vals(p)
            out += (" ".join(repr(float(v[n])) if t in ("float", "double") else str(v[n]) for n, t in props) + eol).encode()
        if face:
            out += ("3 0 1 2" + eol).encode()
    else:
        e = "<" if fmt == "binary_little_endian" else ">"
        code = {"float": "f", "double": "d", "uchar": "B"}
        for p in pts:
            v = vals(p)
            out += struct.pack(e + "".join(code[t] for _, t in props), *[v[n] if t != "uchar" else int(v[n]) for n, t in props])
        if face:
            out += struct.pack(e + "Biii", 3, 0, 1, 2)
    open(path, "wb").write(bytes(out))


AXES = {"x": (1, 0, 0), "y": (0, 1, 0), "z": (0, 0, 1), "-x": (-1, 0, 0), "-y": (0, -1, 0), "-z": (0, 0, -1)}


def room(up="y", tilt_deg=0.0, floor=True, seed=1):
    """Floor 6 x 4 (0.05 grid) and one 2.5 m wall along the x edge; the up axis is `up`; the whole cloud is tilted `tilt_deg` about its own x axis.
    Gaussian noise 0.002 from default_rng(seed). Built Z-up, then turned by a proper rotation so that Z lands on `up`."""
    g = np.arange(0, 6.0001, 0.05)
    pts = [np.array([[x, 0.0, z] for x in g for z in np.arange(0.05, 2.5001, 0.05)])]
    if floor:
        pts.append(np.array([[x, y, 0.0] for x in g for y in np.arange(0, 4.0001, 0.05)]))
    p = np.vstack(pts) + np.random.default_rng(seed).normal(0, 0.002, (sum(len(a) for a in pts), 3))
    u = np.array(AXES[up], dtype=float)
    a = np.array([0.0, 1.0, 0.0]) if abs(u[0]) > 0.5 else np.array([1.0, 0.0, 0.0])
    R = np.column_stack([a, np.cross(u, a), u])  # canonical X, Y, Z -> world
    t = np.radians(tilt_deg)
    T = np.array([[1, 0, 0], [0, np.cos(t), -np.sin(t)], [0, np.sin(t), np.cos(t)]])
    return p @ R.T @ T.T


def write_manifest(folder, name, up="y", form="point_cloud", generator=None):
    """A sealed manifest (RFC 8785, without digest) for one file of `folder`; returns its path."""
    import hashlib, json, rfc8785
    raw = (folder / name).read_bytes()
    doc = {"schemaVersion": 1, "documentType": "venue-capture-manifest", "id": "room-a", "form": form, "files": [{"path": name, "sha256": hashlib.sha256(raw).hexdigest(), "bytes": len(raw)}],
           "tool": {"name": "AnyRecon", "version": "1.0", "licence": "Apache-2.0", "weightsLicence": "Apache-2.0"}, "capture": {"device": "phone", "date": "2026-12-10", "operator": "kỹ sư A"},
           "declared": {"scale": "arbitrary", "upAxis": up, "unit": "unitless"}, **({"generator": generator} if generator else {})}
    doc["digest"] = hashlib.sha256(rfc8785.dumps(doc)).hexdigest()
    (folder / "manifest.json").write_text(json.dumps(doc))
    return folder / "manifest.json"
