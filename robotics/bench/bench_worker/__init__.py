"""MEKONIQ bench worker: the only process that opens the bus (spec B1 §3). Standard library only."""
import hashlib
import math
import re
from pathlib import Path


class BenchError(Exception):
    """A refusal with a code of contracts §3 (or a DRIVE_* command refusal of drive-io); `detail` is for people."""

    def __init__(self, code, detail=""):
        super().__init__(f"{code}: {detail}")
        self.code, self.detail = code, str(detail)[:1000]


CHANNEL_DEFAULTS = {"quickStopRestRadS": 0.05, "quickStopHoldMs": 2000, "wkcErrorCyclesToLoss": 5, "enableTimeoutTicks": 100}   # kit `channel` knobs: tuning for real hardware, not code

# P4: (lower, upper, lower exclusive) of every channel knob, the same as robotics/bench/schemas/bench-kit-v1.schema.json (test_the_worker_bounds_are_the_kit_schema_bounds);
# the worker refuses a kit outside them before it touches the bus, whoever admitted it. Plus wkcErrorCyclesToLoss x cycleMs <= watchdogTicks x 20 ms.
CHANNEL_BOUNDS = {"watchdogTicks": (2, 10, False), "quickStopRestRadS": (0, 0.5, True), "quickStopHoldMs": (20, 4000, False),
                  "wkcErrorCyclesToLoss": (1, 200, False), "enableTimeoutTicks": (10, 500, False)}


# P7: the lock the bench venv is installed from (runbook: pip install --require-hashes -r robotics/bench/requirements.lock); describe reports its sha256 in both roles
LOCK_FILE = Path(__file__).resolve().parents[1] / "requirements.lock"


def lock_digest():
    """sha256 of the lock file's bytes; None only when the file is absent."""
    try:
        return hashlib.sha256(LOCK_FILE.read_bytes()).hexdigest()
    except FileNotFoundError:
        return None


IDENTITY_HEX = re.compile(r"0x[0-9A-Fa-f]{8}")   # the kit schema's pattern for axes[].expect vendorId, productCode and revision


def kit_problems(kit):
    """P7 (the kit schema's rules, for a worker called without the TS client): identity fields 0x + 8 hex digits, a soem kit names its interface; then the channel."""
    out = [f"axes[{i}].expect.{k} {v!r} is not 0x and 8 hex digits" for i, a in enumerate(kit["axes"]) for k, v in a["expect"].items()
           if not (k == "revision" and v is None) and not (isinstance(v, str) and IDENTITY_HEX.fullmatch(v))]
    if kit["bus"]["backend"] == "soem" and not (isinstance(kit["bus"]["interface"], str) and kit["bus"]["interface"]):
        out.append("bus.interface is required on soem (the NIC the worker opens)")
    return out + channel_problems(kit)


def channel_problems(kit):
    """Every way the kit's channel knobs leave their bounds, for people; [] when none. Read by both roles (no bus module imported here).
    JSON has one number type: an integer knob written 5, 5.0 or 5e0 is the integer 5 (as for the TS client and the kit digest), and with no problem the kit's
    channel is rewritten to hold ints. A fraction, a boolean, a string, NaN or an infinity is a problem (review 14fa96b8)."""
    ch, out, whole = kit["channel"], [], {}
    for key, (lo, hi, lo_open) in CHANNEL_BOUNDS.items():
        if key not in ch and key in CHANNEL_DEFAULTS:
            continue
        v, integer = ch.get(key), key != "quickStopRestRadS"
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not math.isfinite(v) or (integer and not float(v).is_integer()):
            out.append(f"channel.{key} {v!r} is not {'an integer' if integer else 'a finite number'}")
        elif v < lo or (lo_open and v == lo) or v > hi:
            out.append(f"channel.{key} {v} outside {'(' if lo_open else '['}{lo}, {hi}]")
        elif integer:
            whole[key] = int(v)
    if not out:
        wkc = ch.get("wkcErrorCyclesToLoss", CHANNEL_DEFAULTS["wkcErrorCyclesToLoss"])
        if wkc * kit["bus"]["cycleMs"] > ch["watchdogTicks"] * 20:
            out.append(f"channel.wkcErrorCyclesToLoss {wkc} x {kit['bus']['cycleMs']} ms is after watchdogTicks {ch['watchdogTicks']} x 20 ms")
    if not out:
        ch.update(whole)
    return out
