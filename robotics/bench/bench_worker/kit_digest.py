"""RFC 8785 kit seal for the standalone, standard-library bench worker. Mirrors packages/contracts/src/canonical.ts."""
import hashlib
import json
import math
from decimal import Decimal

from . import BenchError


def _canonical(value):
    if isinstance(value, dict):
        keys = sorted(value, key=lambda key: key.encode("utf-16-be"))
        return "{" + ",".join(_canonical(k) + ":" + _canonical(value[k]) for k in keys) + "}"
    if isinstance(value, list):
        return "[" + ",".join(_canonical(v) for v in value) + "]"
    if type(value) in (int, float):
        if not math.isfinite(value) or value == int(value) and abs(value) > 2**53 - 1:
            raise ValueError("non-finite number or unsafe integer")
        if value == int(value):
            return str(int(value))  # also -0.0
        # Python and ECMAScript use the shortest round-tripping binary64 decimal.
        # ECMAScript uses fixed point down to 1e-6 and omits leading zeros in exponents.
        mantissa, separator, exponent = repr(value).partition("e")
        if not separator:
            return mantissa
        if abs(value) >= 1e-6:
            return format(Decimal(repr(value)), "f")
        return f"{mantissa}e{int(exponent)}"
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


def verified_kit_digest(kit):
    """Hash the document without its top-level seal; a stale or invalid seal fails before any port opens."""
    try:
        body = {k: v for k, v in kit.items() if k != "digest"}
        actual = hashlib.sha256(_canonical(body).encode()).hexdigest()
    except (ValueError, OverflowError, RecursionError) as e:
        raise BenchError("KIT_DIGEST_MISMATCH", str(e)) from e
    if actual != kit.get("digest"):
        raise BenchError("KIT_DIGEST_MISMATCH", "the kit document does not match its seal")
    return actual
