"""A1 kinematic and dynamic oracle (spec MKQ-ENG-A1-01 §3): an engineer tool, outside the portable closure and the runtime image (T-D12)."""
import sys

# the oracle imports mujoco_worker from robotics/simulation-mujoco, a portable tool root: a __pycache__ there makes the Lab launcher refuse the closure
sys.dont_write_bytecode = True
VERSION = "1"
