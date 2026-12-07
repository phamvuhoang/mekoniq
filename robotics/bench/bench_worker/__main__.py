"""bench_worker --role bus|sensors --kit FILE --kit-sha256 HEX --bus sim|soem --session-id ID [--read-only]

Launch recipe (copy it as is): `-I` drops the working directory from sys.path (safe-path mode, Python >= 3.11), so `python -I -m bench_worker` cannot find the
package; pass the package root (the directory that holds `bench_worker/`, i.e. robotics/bench) as an argument to a fixed bootstrap:

    <python> -I -B -c "import runpy, sys; sys.path.insert(0, sys.argv.pop(1)); runpy.run_module('bench_worker', run_name='__main__', alter_sys=True)" \
        <abs path>/robotics/bench --role bus --kit <abs path to kit.json> --kit-sha256 <hex> --bus sim --session-id <id> [--read-only]

`--kit-sha256` is the SHA-256 of the kit bytes the client validated (P5 of plan 02): the worker hashes the bytes it reads, once, and parses those same bytes;
another hash is BENCH_KIT_CHANGED, exit 2, before any bus or port. describe reports it (kitSha256).

Role `bus` answers every op but imuConfigure (simEvent only on the simulated bus); role `sensors` (K06) answers describe, open, step, imuConfigure, stop and never imports bus*. A malformed line, a request of another session or
an internal error answers once, stops the drives and exits 1; stdin closing is a stop. The last stderr line is {"event":"stopped","controlwords":[...]} (the sensors role: {"event":"stopped"});
a stop whose sequence failed adds "error" and "finalWrite" (which axis confirmed the last 0x0000).

The stop path (P2 of plan 02) is also taken without a request: a WORKER_* answer (a bus error after an accepted command) ends the loop, exit 1; SIGTERM ends it,
exit 128 + 15, and while a request is being handled it waits for that request to finish (never cut a cycle in half); an error in the free-run loop (nobody to
answer) stops the drives inside the loop, then ends the process the SIGTERM way with exit 1."""
import argparse
import hashlib
import json
import os
import signal
import sys

from . import BenchError
from .wire import MAX_LINE_BYTES, parse_request, response


class _Terminate(BaseException):
    """Raised by the SIGTERM handler while the loop waits on stdin; a BaseException so no `except Exception` of a request swallows it."""


def serve(session, session_id, ctl=None):
    """`ctl` is shared with the session's on_fatal: {"busy", "signal", "fatal"}."""
    ctl = ctl if ctl is not None else {}
    ctl.update(busy=False, signal=None, fatal=ctl.get("fatal", False))
    out, code, stopped = sys.stdout, 0, None

    def on_signal(signum, frame):
        ctl["signal"] = signum
        if not ctl["busy"]:
            raise _Terminate()
    previous = signal.signal(signal.SIGTERM, on_signal)
    try:
        while not ctl["signal"]:
            raw = sys.stdin.buffer.readline(MAX_LINE_BYTES + 1)
            if not raw:
                break
            ctl["busy"], result = True, None
            try:
                req = parse_request(raw, session_id)
            except BenchError as e:
                out.write(response("invalid", session.tick, error=e) + "\n")
                out.flush()
                code = 1
                break
            try:
                result = session.handle(req["op"], req["payload"], req["expectedTick"])
                line = response(req["requestId"], session.tick, result)
            except BenchError as e:
                line, code = response(req["requestId"], session.tick, error=e), 1 if e.code.startswith("WORKER_") else 0   # WORKER_*: answered once, then stop
            except Exception as e:  # noqa: BLE001  an internal fault: answer, stop the drives, exit
                line, code = response(req["requestId"], session.tick, error=BenchError("WORKER_LOST", f"{type(e).__name__}: {e}")), 1
            out.write(line + "\n")
            out.flush()
            ctl["busy"] = False
            if code or req["op"] == "stop":
                stopped = result if req["op"] == "stop" and not code else None
                break
    except _Terminate:
        pass
    finally:
        ctl["busy"] = True                                   # a second SIGTERM while stopping is recorded, never raised into the stop
        if stopped is None:
            stopped = session.handle("stop", {}, session.tick)
        extra = {k: stopped[k] for k in ("error", "finalWrite") if k in stopped}
        sys.stderr.write(json.dumps({"event": "stopped"} | ({"controlwords": stopped["controlwords"]} if "controlwords" in stopped else {}) | extra) + "\n")
        sys.stderr.flush()
        signal.signal(signal.SIGTERM, previous)
    if ctl["fatal"]:
        return 1
    return 128 + ctl["signal"] if ctl["signal"] else code


def main(argv=None):
    ap = argparse.ArgumentParser(prog="bench_worker")
    ap.add_argument("--role", required=True, choices=["bus", "sensors"])
    ap.add_argument("--kit", required=True)
    ap.add_argument("--kit-sha256", required=True, type=_sha256)
    ap.add_argument("--bus", required=True, choices=["sim", "soem"])
    ap.add_argument("--session-id", required=True)
    ap.add_argument("--read-only", action="store_true")
    args = ap.parse_args(argv)
    if args.bus == "soem":
        print("bench_worker: soem bus is added in K08", file=sys.stderr)
        return 2
    with open(args.kit, "rb") as f:
        raw = f.read()                                      # read once: the bytes hashed are the bytes parsed
    sha = hashlib.sha256(raw).hexdigest()
    if sha != args.kit_sha256:
        print(f"bench_worker: BENCH_KIT_CHANGED the kit file is {sha}, the client validated {args.kit_sha256}", file=sys.stderr)
        return 2
    try:                                                    # strict JSON: NaN and Infinity are not numbers of a kit (review 14fa96b8); the TS client refuses them too
        kit = json.loads(raw.decode("utf-8"), parse_constant=_no_constant)
    except (ValueError, UnicodeDecodeError) as e:
        print(f"bench_worker: BENCH_KIT_INVALID {e}", file=sys.stderr)
        return 2
    if kit["bus"]["backend"] != args.bus:
        print(f"bench_worker: the kit's bus backend is {kit['bus']['backend']!r}, not {args.bus!r}", file=sys.stderr)
        return 2
    from . import kit_problems                              # P4, P7: both roles refuse a kit out of bounds (channel, identity fields, soem interface) before any bus or port
    if problems := kit_problems(kit):
        print(f"bench_worker: BENCH_KIT_INVALID {'; '.join(problems)}", file=sys.stderr)
        return 2
    if args.role == "sensors":
        from .sensor_session import SensorSession
        try:
            session = SensorSession(kit, os.path.dirname(os.path.abspath(args.kit)), read_only=args.read_only, kit_sha256=sha)
        except BenchError as e:
            print(f"bench_worker: {e}", file=sys.stderr)
            return 2
        return serve(session, args.session_id)
    from .bus_sim import SimBus
    from .session import BenchSession
    ctl = {"fatal": False}

    def on_fatal():                                          # from the free-run thread, after it stopped the drives: end the process the SIGTERM way
        ctl["fatal"] = True
        os.kill(os.getpid(), signal.SIGTERM)
    return serve(BenchSession(kit, SimBus(kit), read_only=args.read_only, free_run=True, on_event=_event_line, on_fatal=on_fatal, kit_sha256=sha), args.session_id, ctl)


def _no_constant(name):
    raise ValueError(f"{name} is not a JSON number")


def _sha256(v):
    if len(v) != 64 or any(c not in "0123456789abcdef" for c in v):
        raise argparse.ArgumentTypeError("64 lowercase hex characters")
    return v


def _event_line(event):
    """A free-run event (commandTimeout, freeRunIdle, freeRunError) as one stderr line; the last line stays {"event":"stopped",...} (serve writes it after stop)."""
    sys.stderr.write(json.dumps(event, separators=(",", ":")) + "\n")
    sys.stderr.flush()


if __name__ == "__main__":
    sys.exit(main())
