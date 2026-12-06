"""PLY writer shared by the S-SCAN capture tests (plan 04 Task 5): every variant the reader must accept or refuse, from numpy only."""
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
