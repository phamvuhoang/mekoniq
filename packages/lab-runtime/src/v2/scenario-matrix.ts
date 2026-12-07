// SIM-10 scenario matrix: one row per verification id (lab/docs/specs/2026-11-05-digital-twin/verification.md §FD/BV/SYS) bound to the
// runner scenarios of the registry, requirement refs, fixtures, tests, backend support, an oracle and the invariants/measurements the
// evidence builder evaluates. `admitScenario` answers before any effect: a missing required backend is unavailable, never a mock fallback.
// backendSupport is what THIS runtime implements (hardware is plan 03+), not the spec's M/S/H wish list, which lives in requirementIds.
import {defaultCatalog,type CapabilityCatalog,type Mode} from './capabilities';
import {scenarioRegistry,type ScenarioDefinition} from './scenario-registry';
export interface MatrixRow {
 id:string;title:string;requirementIds:string[];
 /** Registry scenarios the row owns ([] = covered by domain/acceptance tests only). */
 runnerScenarios:string[];fixtures:string[];
 /** `path::test title` or a bare file; the file must exist in the source checkout. */
 tests:string[];backendSupport:{mock:boolean;simulation:boolean;hardware:boolean};oracle:string;
 /** Physics/plant quantities only a simulation backend can produce; not_run in mock, named so a report never silently omits them. */
 measurements:string[];
 /** Business invariants evaluated on the journal-backed report in every mode (reports/simulation-evidence.ts). */
 invariants:string[];
 /** The row needs the coffee cell (process model + arm) besides the AMR. */
 cell:boolean;
}
const R='tests/fixtures/digital-twin/restaurant-v2.json',K='tests/fixtures/digital-twin/corridor-v2.json',SC='tests/fixtures/digital-twin/scenarios',CUP='tests/fixtures/digital-twin/assets/cup-v1.json';
const ACC=(id:string)=>`tests/acceptance/lab-v2-mock.acceptance.test.ts::${id}`,MOCK=(t:string)=>`tests/integration/lab-v2-mock.test.ts::${t}`,MIX=(t:string)=>`tests/integration/lab-v2-mixed.test.ts::${t}`;
const FOOD=['served-after-handoff','arrival-from-observation'],PHYS=['contacts','minSeparationM','physical-stop','sensor-evidence'];
const BEV=[...FOOD,'cup-ownership-traceable','recipe-steps-in-order','no-measured-provenance-from-model'];
const amr={mock:true,simulation:true,hardware:false},business={mock:true,simulation:false,hardware:false};
const armsim={mock:true,simulation:true,hardware:false},ARMC='integrations/arm-controller/tests';
export const armRows:readonly MatrixRow[]=[
 {id:'ARM01',title:'Pose/joint fixture: independent FK, seeded IK, approach->grasp->place trace with commanded and actual apart',requirementIds:['ARM-01','ARM-03','UX-13','UX-14','UX-15'],runnerScenarios:[],fixtures:['integrations/arm-controller/models/puma560-reference/reference-poses.json'],cell:true,
  tests:['tests/integration/lab-v2-arm-model.test.ts','tests/integration/lab-v2-arm.test.ts',`${ARMC}/test_model_units.py`],backendSupport:armsim,oracle:'units and frames explicit; FK/IK residual under the fixture tolerance; commanded and actual joints never merged; controller_sim origin from the bridge',measurements:['controller-trace'],invariants:[]},
 {id:'ARM02',title:'Target outside the workspace, joint limit or invalid configuration refused with a reason',requirementIds:['ARM-03'],runnerScenarios:[],fixtures:['integrations/arm-controller/models/puma560-reference/reference-poses.json'],cell:true,
  tests:['tests/integration/lab-v2-arm-model.test.ts',`${ARMC}/test_model_units.py`,`${ARMC}/test_arbiter.py`],backendSupport:armsim,oracle:'solver/controller refuses with a structured reason; nothing is clipped into a success; no trajectory outside the limits',measurements:['controller-rejection'],invariants:[]},
 {id:'ARM03',title:'Self, scene/fixture/robot and attached-cup swept-path collision over the whole trajectory, thin obstacle between samples',requirementIds:['ARM-04','SIM-05','UX-19'],runnerScenarios:[],fixtures:['tests/fixtures/digital-twin/arm-fk-golden.json'],cell:true,
  tests:['tests/integration/lab-v2-arm-collision-evidence.test.ts','tests/integration/lab-v2-arm-safety-model.test.ts','tests/integration/lab-v2-arm-scene.test.ts','tests/integration/lab-v2-arm-inactive-scene.test.ts','robotics/simulation/tests/test_arm_swept_path.py'],backendSupport:armsim,
  oracle:'geometric checker over every interval with a conservative bound; allowed contacts only per phase; missing checker/geometry/trace or a revision mismatch is not_run and blocks R-SIM; a viewer overlap is never evidence',measurements:['collision-check','swept-path-coverage'],invariants:[]},
 {id:'ARM04',title:'Near singularity, IK branch change, velocity/acceleration beyond limits',requirementIds:['ARM-03'],runnerScenarios:[],fixtures:['integrations/arm-controller/models/puma560-reference/reference-poses.json'],cell:true,
  tests:['tests/integration/lab-v2-arm-model.test.ts',`${ARMC}/test_model_units.py`],backendSupport:armsim,oracle:'continuity kept or refused by policy; trajectory bounded by real limits; solver/controller trace recorded',measurements:['controller-continuity'],invariants:[]},
 {id:'ARM05',title:'Following error, stop or E-stop during motion, then reset',requirementIds:['ARM-05','ARM-07','HW-03'],runnerScenarios:[],fixtures:['tests/fixtures/digital-twin/arm/messages.json'],cell:true,
  tests:['tests/integration/lab-v2-arm-faults.test.ts',`${ARMC}/test_arbiter.py`,`${ARMC}/test_hmi_actions.py`],backendSupport:armsim,oracle:'request, ACK and observed stop kept apart; reset never resumes; actual joint and cup state reconciled',measurements:['physical-stop'],invariants:['cup-ownership-traceable']},
 {id:'ARM06',title:'Lost link or reboot after accepted and before completed',requirementIds:['ARM-06','ARM-07','BV-06'],runnerScenarios:[],fixtures:['tests/fixtures/digital-twin/arm/messages.json','integrations/arm-controller/tests/fixtures/coffee-handoff.json'],cell:true,
  tests:['tests/integration/lab-v2-arm.test.ts',`${ARMC}/test_bridge_recovery.py`,'tests/integration/lab-v2-recovery.test.ts'],backendSupport:armsim,oracle:'no blind resend; unknown keeps resource/cup ownership until reconcile; reconnect never runs by itself',measurements:['controller-reconcile'],invariants:['cup-ownership-traceable']},
];
export const scenarioMatrix:readonly MatrixRow[]=[
 ...armRows,
 {id:'FD01',title:'One order, one robot: kitchen -> table -> parking',requirementIds:['FD-01','FD-02','FD-04','FD-08'],runnerScenarios:['FD01'],fixtures:[R],cell:false,
  tests:[MOCK('FD01: same seed and inputs give the same canonical outcome, built from journal events and three observed legs'),'tests/integration/lab-v2-sil-campaign.test.ts','tests/integration/lab-v2-simulation-report.test.ts',ACC('FD01')],
  backendSupport:amr,oracle:'served only after CargoLoaded and DeliveryHandedOff in the journal; arrival from an observed completion; parked, never charging',measurements:PHYS,invariants:[...FOOD,'parked-not-charging']},
 {id:'FD02',title:'Two tables on one batched mission with food and an identified cup',requirementIds:['FD-01','FD-04','FD-08'],runnerScenarios:['FD02','FD02-cups'],fixtures:[R,CUP],cell:true,
  tests:[MIX('FD02-cups carries food and its identified coffee cup on one mission, then serves each allocation once'),ACC('FD02')],
  backendSupport:amr,oracle:'each handoff transfers only its own allocation; cup ids never mix; remaining stops and cargo match the journal',measurements:PHYS,invariants:[...FOOD,'cup-ownership-traceable']},
 {id:'FD03',title:'A person crosses the route on schedule, then leaves',requirementIds:['FD-02','FD-03','SIM-10'],runnerScenarios:['FD03'],fixtures:[R,`${SC}/fd03-crossing.json`],cell:false,
  tests:[MOCK('contact with an injected obstacle fails the leg; no arrival, no completion, contact counted'),ACC('FD03'),'robotics/simulation/tests/test_dynamic_scene.py'],
  backendSupport:amr,oracle:'no modelled contact; resume carries a reason; SIL adds sampled trajectory, contacts and separation from the engine',measurements:[...PHYS,'sampled-trajectory'],invariants:[...FOOD,'no-false-arrival']},
 {id:'FD04',title:'A chair blocks the table; the only lane closes, then reopens',requirementIds:['FD-02','FD-03','SIM-10'],runnerScenarios:['FD04','FD04-blocked','FD04-reopen'],fixtures:[R,`${SC}/fd04-blocked.json`],cell:false,
  tests:[MOCK('unreachable goal is rejected by the model and never completes the mission'),ACC('FD04-chair'),ACC('FD04-blocked'),ACC('FD04-reopen')],
  backendSupport:amr,oracle:'no false arrival; blocked/no-path/attention carry a reason; no teleport; reopening resumes by policy only',measurements:[...PHYS,'sampled-trajectory'],invariants:[...FOOD,'no-false-arrival']},
 {id:'FD05',title:'Payload, battery, capability or target binding refused before native start',requirementIds:['FD-05'],runnerScenarios:['FD05-payload','FD05-battery','FD05-capability','FD05-binding'],fixtures:[R],cell:false,
  tests:[ACC('FD05'),'tests/integration/robot-admission.test.ts'],backendSupport:business,oracle:'admission refuses with the exact code; nothing is served and no cargo is reduced',measurements:[],invariants:['arrival-from-observation']},
 {id:'FD06',title:'Cancel or retarget while the robot holds food or a cup',requirementIds:['FD-04','FD-06'],runnerScenarios:[],fixtures:[R,CUP],cell:true,
  tests:[MIX('cancelling a mixed mission after both loads retains the cup on its robot until the return confirmation'),ACC('FD06-cancel'),ACC('FD06-retarget')],
  backendSupport:business,oracle:'the mission stops on evidence; cargo stays recorded with a disposition; nothing is reported delivered',measurements:[],invariants:['cup-ownership-traceable']},
 {id:'FD07',title:'Two robots contend for one narrow corridor and the pickup slot',requirementIds:['FD-07','SIM-10'],runnerScenarios:['FD07'],fixtures:[K,`${SC}/fd07-corridor.json`],cell:false,
  tests:[MOCK('FD07: two robots never own the constrained corridor at once; one progresses at a time and both deliver'),'tests/integration/lab-v2-zone-bridge.test.ts','tests/integration/lab-v2-sil-campaign.test.ts','robotics/simulation/tests/test_two_robots.py',ACC('FD07'),ACC('FD07-ttl')],
  backendSupport:amr,oracle:'one zone owner at a time by policy; unknown never releases a zone on TTL alone; both robots deliver',measurements:[...PHYS,'sampled-trajectory'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'FD08',title:'Map revision change, stale pose and lost localization before arrival',requirementIds:['UX-14','UX-16','UX-17','FD-05'],runnerScenarios:[],fixtures:[R,`${SC}/fd08-localization.json`],cell:false,
  tests:['tests/integration/lab-v2-simulated-navigation.test.ts',ACC('FD08-localization'),ACC('FD08-map'),ACC('FD08-rebind')],
  backendSupport:amr,oracle:'dispatch/arrival blocked or attention raised; last known pose marked stale; a new map needs new bindings',measurements:[...PHYS,'localization-covariance','map-identity'],invariants:['arrival-from-observation']},
 {id:'BV01',title:'Espresso and iced milk coffee: recipe -> verify -> arm -> robot -> table',requirementIds:['BV-01','BV-03','BV-04','BV-05','BV-08','SIM-08'],runnerScenarios:['BV01'],fixtures:['tests/fixtures/digital-twin/sil/bv01.json',CUP,'tests/fixtures/digital-twin/assets/service-robot-v1.json'],cell:true,
  tests:['tests/integration/lab-v2-bv01-sil.test.ts',MOCK('v2 gateway runs the coffee set once every mock backend of it is enabled; hardware stays denied'),'tests/integration/beverage-handoff.test.ts','tests/integration/beverage-simulator.test.ts','tests/integration/coffee-transfer.test.ts',ACC('BV01')],
  backendSupport:amr,oracle:'recipe steps at the locked revision; espresso runs no ice or milk; one cup owner; verified dose before pickup; the right cup at the table',measurements:PHYS,invariants:[...BEV,'espresso-without-ice-or-milk','parked-not-charging']},
 {id:'BV02',title:'No cup, wrong cup type/capacity, or cup removed mid-brew',requirementIds:['BV-02','BV-07'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/coffee-policy.test.ts',ACC('BV02-nocup'),ACC('BV02-type'),ACC('BV02-removed')],backendSupport:amr,oracle:'no start without a cup; a lost cup follows the interlock policy with partial/unknown recorded; never cup-ready',measurements:['cup-presence'],invariants:['cup-ownership-traceable','no-measured-provenance-from-model']},
 {id:'BV03',title:'Milk out, ice jam, two orders on one machine/arm, pickup robot not ready',requirementIds:['BV-02','BV-07'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/coffee-simulation-resources.test.ts','tests/integration/beverage-simulator.test.ts',ACC('BV03-milk'),ACC('BV03-ice'),ACC('BV03-contention')],backendSupport:amr,oracle:'resources are never shared against policy; fail/queue carry a reason; partial quantities are kept; a retry never adds blindly',measurements:['milk-level','ice-mass','cell-busy'],invariants:['recipe-steps-in-order','no-measured-provenance-from-model']},
 {id:'BV04',title:'Brew/dispense timeout, under/over dose, sensor outlier',requirementIds:['BV-03','SIM-08'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/coffee-simulation-evidence.test.ts','tests/integration/coffee-policy.test.ts',ACC('BV04-timeout'),ACC('BV04-tolerance')],backendSupport:amr,oracle:'not ready outside tolerance or without a trusted measurement; requested/observed/accepted kept apart',measurements:['dose-measurement','brew-timeout'],invariants:['recipe-steps-in-order','no-measured-provenance-from-model']},
 {id:'BV05',title:'Lost ACK after accepted brew/dispense, disconnect/reboot, duplicate command id',requirementIds:['BV-06','SIM-08'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/beverage-simulator.test.ts','tests/integration/coffee-recovery.test.ts',ACC('BV05')],backendSupport:amr,oracle:'one effect or an unknown with reconcile; never a second brew/dispense; cup and liquid lifecycle never reset',measurements:['ack-loss','reconcile-state'],invariants:['recipe-steps-in-order','no-measured-provenance-from-model']},
 {id:'BV06',title:'Cup/order/recipe revision mismatch, wrong step order, over capacity',requirementIds:['BV-01','BV-05'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/coffee-policy.test.ts','tests/integration/coffee-simulation-evidence.test.ts',ACC('BV06-order')],backendSupport:business,oracle:'refused before the invalid step; no other cup goes to the order; no new recipe revision for an old run',measurements:[],invariants:['recipe-steps-in-order']},
 {id:'BV07',title:'Pickup timeout, dock error, arm not done placing, cancel mid-cycle',requirementIds:['BV-05','BV-07','SIM-08'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/beverage-handoff.test.ts','tests/integration/coffee-transfer.test.ts',ACC('BV07-dock'),ACC('BV07-drop'),ACC('BV07-cancel')],backendSupport:amr,oracle:'the robot never leaves without the right cup; arm and robot never own a cup together; full/partial/unknown cups get a disposition',measurements:['dock-error','tray-presence','release-ack'],invariants:['cup-ownership-traceable']},
 {id:'BV08',title:'Machine not ready, cleaning overdue, milk batch or sensor freshness below policy',requirementIds:['BV-02','BV-07','BV-08'],runnerScenarios:[],fixtures:[CUP],cell:true,
  tests:['tests/integration/coffee-policy.test.ts',ACC('BV08-ready'),ACC('BV08-cleaning')],backendSupport:business,oracle:'the related step is blocked with a reason code; fresh readiness reopens only the allowed step; interlocks survive reboot',measurements:[],invariants:['recipe-steps-in-order']},
 {id:'SYS01',title:'Same inputs under different render rates, background tabs and run speeds',requirementIds:['QA-02','QA-03','QA-04'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-sim-clock.test.ts',ACC('SYS01')],backendSupport:amr,oracle:'canonical trace and assertions identical; render is never the clock; the manifest names the backend set',measurements:['clock-barrier'],invariants:['arrival-from-observation']},
 {id:'SYS02',title:'UI, gateway or executor loss; crash after accept; reconnect and reclaim',requirementIds:['FD-06','BV-06','QA-05','QA-11'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-sim-recovery.test.ts','tests/integration/lab-v2-recovery.test.ts',ACC('SYS02-executor'),ACC('SYS02-ui')],backendSupport:amr,oracle:'no owner change or duplicated effect; stale and unknown kept apart; the recovery trace is complete',measurements:['worker-loss-unknown'],invariants:['arrival-from-observation']},
 {id:'SYS03',title:'Duplicate, reordered and delayed observations; stale retained completion',requirementIds:['QA-05','QA-10'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-sim-clock.test.ts','tests/integration/coffee-simulation-resources.test.ts',ACC('SYS03')],backendSupport:amr,oracle:'no terminal state revives; served or dose never counted twice; correlation and sequence stay valid',measurements:['telemetry-ingest'],invariants:['arrival-from-observation']},
 {id:'SYS04',title:'Edited geometry/recipe/profile, old or malformed imports, reopened saved runs',requirementIds:['UX-12','UX-16','UX-20','QA-09'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-checkpoint-compat.test.ts',ACC('SYS04')],backendSupport:business,oracle:'explicit migration; a bad import never corrupts the project; old reports stay immutable and scoped stale',measurements:[],invariants:[]},
 {id:'SYS05',title:'Replay, scrub, import and export of reports with action-like fields',requirementIds:['UX-09','QA-06'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-report.test.ts',ACC('SYS05')],backendSupport:amr,oracle:'no effect or control network call from a replay; unknown input refused or kept inert by schema',measurements:['replay-inert'],invariants:[]},
 {id:'SYS06',title:'Backend missing or wrong version; mode change mid-run; backend death mid-run',requirementIds:['UX-19','QA-07','SIM-10'],runnerScenarios:[],fixtures:[R],cell:false,
  tests:['tests/integration/lab-v2-scenario-matrix.test.ts::missing required backend cannot silently produce a passing run','tests/integration/lab-v2-contracts.test.ts',ACC('SYS06')],backendSupport:amr,oracle:'blocked with a reason; no fallback; the run backend is immutable; unknown stays unknown',measurements:['backend-admission'],invariants:[]},
 {id:'WB-BV01',title:'Espresso and iced milk coffee with the arm as a Webots plant under position servo: recipe -> verify -> arm -> robot -> table (BV01 business template)',requirementIds:['BV-01','BV-03','BV-04','BV-05','BV-08','SIM-08','SIM-10'],runnerScenarios:['WB-BV01'],
  fixtures:['robotics/simulation-3d/fixtures/arm-ref-3d-v1/component.json','tests/fixtures/digital-twin/assets/service-robot-v1.json'],cell:true,
  tests:['tests/integration/webots-arm-bv01.test.ts','tests/integration/webots-arm-faults.test.ts','tests/integration/webots-arm-double.test.ts','tests/integration/webots-arm-programs.test.ts','tests/integration/webots-arm-readiness.test.ts'],
  backendSupport:{mock:false,simulation:true,hardware:false},oracle:'the BV01 oracle on the arm plant: grip and release are events of the program state machine, never physics; ARM03 is the swept capsule check on the ACTUAL joints every tick; a following error or a plant-reported collision stops the program with the cup still held; a lost worker or engine leaves the outcome unknown, never resent',
  measurements:['arm-tracking','arm-collision'],invariants:[...BEV,'espresso-without-ice-or-milk','parked-not-charging']},
 {id:'MJ-CELL-BV01',title:'Two coffees delivered through one MuJoCo arm/AMR/free-cup world with Source custody',requirementIds:['BV-01','BV-07','SIM-10'],runnerScenarios:['MJ-CELL-BV01'],fixtures:['robotics/simulation-mujoco/fixtures/coffee-delivery-cell-v1/lab-world-scene.json'],cell:true,tests:['tests/unit/world-handoff-policy.test.ts','tests/integration/mujoco-cell-bv01.test.ts','tests/integration/mujoco-cell-faults.test.ts','tests/security/mujoco-world-authority.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'Source-correlated arm and tray observers share one engine provenance;10-tick dock,25-tick receipt,actual withdrawal before movement;only recipient confirmations serve;unknown never retries or respawns',measurements:['world-observations','cup-lifecycle','dock-window','receipt-window','withdrawal'],invariants:[...BEV,'no-false-arrival','cup-ownership-traceable']},
 {id:'MJ-BV01',title:'Espresso and iced milk coffee with the arm as a MuJoCo xArm 6 that grips by contact: recipe -> verify -> arm -> robot -> table (BV01 business template)',requirementIds:['BV-01','BV-03','BV-04','BV-05','BV-08','SIM-08','SIM-10'],runnerScenarios:['MJ-BV01'],
  fixtures:['robotics/simulation-mujoco/fixtures/xarm6-g2-v1/component.json','robotics/simulation-mujoco/fixtures/xarm6-g2-v1/coffee-cell-project.json'],cell:true,
  tests:['tests/integration/mujoco-arm-bv01.test.ts','tests/integration/mujoco-arm-faults.test.ts','tests/integration/mujoco-arm-programs.test.ts','tests/integration/mujoco-arm-readiness.test.ts','tests/integration/mujoco-arm-worker.test.ts'],
  backendSupport:{mock:false,simulation:true,hardware:false},oracle:'the BV01 oracle on the contact arm plant: the cup is held, lifted and released only on the plant\'s word (pads, height, resting on the tray); ARM03 is the swept capsule check on the ACTUAL joints every tick with the cell\'s allowed contacts; a following error, an engine-reported collision or a dropped cup stops the program with the gripper command unchanged; a lost worker leaves the outcome unknown, never resent',
  measurements:['arm-tracking','arm-collision'],invariants:[...BEV,'espresso-without-ice-or-milk','parked-not-charging']},
 {id:'IR-FD01',title:'One order, one robot on the IR-SIM 2D plant: kitchen -> table -> parking (FD01 business template)',requirementIds:['FD-01','FD-02','FD-04','FD-08','SIM-10'],runnerScenarios:['IR-FD01'],fixtures:['robotics/navigation-2d/fixtures/serve-demo-v1/serve-project.json'],cell:false,
  tests:['tests/integration/irsim-mission.test.ts','tests/integration/irsim-recovery.test.ts','tests/integration/irsim-readiness.test.ts','tests/security/irsim-authority.test.ts'],
  backendSupport:{mock:false,simulation:true,hardware:false},oracle:'served only after CargoLoaded and DeliveryHandedOff in the journal; navigation arrival ends a leg only; cancel only on a stopped observation; a lost step ACK stays unknown and is never resent',
  measurements:['sampled-trajectory','worker-loss-unknown'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'IR-VEN',title:'Venue model on the IR-SIM 2D plant: FD01 on a venue, and the same four orders with one and two robots (R6 VEN04/RDY03)',requirementIds:['R6-03','R6-08','FD-01','SIM-10'],runnerScenarios:['IR-VEN-FD01','IR-VEN01','IR-VEN02'],fixtures:['tests/support/venue.ts'],cell:false,
  tests:['tests/integration/venue-irsim.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'the run bundle carries the venue model whose id, revision and digest the scene world repeats; served only after CargoLoaded and DeliveryHandedOff; both fleet runs see the same orders and seed and repeat to the same result digest',
  measurements:['sampled-trajectory'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'TUNE01',title:'Single-axis bench runs (wheels or one xArm axis): closed signals, 500-tick bound, durable 500 Hz trace read back, response metrics or their reasons; a drive fault or engine instability is a result',requirementIds:['R4-TUNE01','R4-TUNE02','R4-TUNE03','R4-TUNE05'],runnerScenarios:['MJ-BENCH-WHEEL','MJ-BENCH-ARM'],
  fixtures:['robotics/simulation-mujoco/fixtures/serve-payload-v1/navigation-scene.json','robotics/simulation-mujoco/fixtures/xarm6-g2-v1/component.json','robotics/simulation-mujoco/fixtures/drive-v1/tuning-envelope-v1.json','robotics/simulation-mujoco/fixtures/drive-v1/control-oracle-v1.json'],cell:false,
  tests:['tests/integration/mujoco-bench.test.ts','tests/security/lab-bench.test.ts','tests/unit/tuning-metrics.test.ts','tests/unit/bench-signals.test.ts','robotics/simulation-mujoco/tests/test_bench.py'],backendSupport:{mock:false,simulation:true,hardware:false},
  oracle:'metrics on the TRUE state of the trace as read back from its immutable chunks (a gap or a bad chunk is null samples, so TRACE_GAP, never skipped); a drive fault or PLANT_UNSTABLE ends the bench as that result with every metric unavailable; the user draft is admitted byte for byte or refused (DRIVE_PLANT_MISMATCH), never re-sealed',
  measurements:['drive-trace','response-metrics','effective-inertia'],invariants:[]},
 {id:'MJ-FD01',title:'One payload AMR on MuJoCo (FD01 business template, not calibrated)',requirementIds:['FD-01','FD-02','FD-04','FD-08','SIM-10'],runnerScenarios:['MJ-FD01'],fixtures:['robotics/simulation-mujoco/fixtures/serve-payload-v1/serve-3d-project.json'],cell:false,
  tests:['tests/integration/mujoco-mobile-worker.test.ts','tests/integration/mujoco-mobile-readiness.test.ts','tests/unit/mujoco-drive.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'source journal owns cargo and handoff; observed mobile physics may stop with BASE_TIPPED or LOAD_FELL; unknown physics or lost ACK stays unknown; no hardware qualification',measurements:['sampled-trajectory','engine-loss-unknown','tilt-and-height'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'MJ-TRAY01',title:'Three cups on one tray on MuJoCo: five registered experiments (nominal, low friction, high acceleration, torque-limited motor, a person crossing); not calibrated',requirementIds:['R4-12','FD-01','FD-04','SIM-10'],runnerScenarios:['MJ-TRAY01'],fixtures:['robotics/simulation-mujoco/fixtures/serve-tray-v1/cup-triple.json','robotics/simulation-mujoco/fixtures/serve-tray-v1/tray-policy-v1.json'],cell:false,
  tests:['tests/integration/mujoco-tray.test.ts','tests/integration/mujoco-tray-compile.test.ts','tests/unit/tray-oracle.test.ts','tests/unit/tray-experiments.test.ts','tests/unit/tray-fixture.test.ts','robotics/simulation-mujoco/tests/test_mobile_actor.py','robotics/simulation-mujoco/tests/test_tray.py'],backendSupport:{mock:false,simulation:true,hardware:false},
  oracle:'source journal owns cargo and handoff; for the low-friction and high-acceleration variants the slip onset is judged against the analytic Coulomb bound mu*g within the declared tolerances, and "no slip expected" is a valid result; a person crossing must not be touched; observed physics may stop with BASE_TIPPED or LOAD_FELL',measurements:['load-slip','support-acceleration','service-time','stop-distance'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'WB-FD01',title:'One order, one robot on the Webots 3D plant: kitchen -> table -> parking (FD01 business template)',requirementIds:['FD-01','FD-02','FD-04','FD-08','SIM-10'],runnerScenarios:['WB-FD01'],fixtures:['robotics/simulation-3d/fixtures/serve-3d-v1/serve-3d-project.json'],cell:false,
  tests:['tests/integration/webots-mission.test.ts','tests/integration/webots-faults.test.ts','tests/integration/webots-readiness.test.ts','tests/security/webots-authority.test.ts'],
  backendSupport:{mock:false,simulation:true,hardware:false},oracle:'served only after CargoLoaded and DeliveryHandedOff in the journal; navigation arrival ends a leg only; cancel only on a stopped observation; a lost step ACK stays unknown and is never resent',
  measurements:['sampled-trajectory','engine-loss-unknown','tilt-and-height'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'IR-FD03',title:'A person crosses the route on the IR-SIM 2D plant: hold/replan on LiDAR, no contact, resume (FD03 business template)',requirementIds:['FD-03','SIM-10'],runnerScenarios:['IR-FD03'],fixtures:['robotics/navigation-2d/fixtures/serve-demo-v1/serve-project.json'],cell:false,
  tests:['tests/integration/irsim-faults.test.ts','tests/integration/irsim-batch.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'the scheduled actor is seen by the LiDAR (observation refs), never touched (polygon separation > 0, no engine contact), and the order is served after the handoff',
  measurements:['sampled-trajectory','actor-schedule'],invariants:[...FOOD,'no-false-arrival']},
 {id:'IR-FD04',title:'The destination handoff is walled in on the IR-SIM 2D plant: no_path before driving, nothing served (FD04 business template)',requirementIds:['FD-04','SIM-10'],runnerScenarios:['IR-FD04'],fixtures:['robotics/navigation-2d/fixtures/serve-demo-v1/serve-enclosed-project.json'],cell:false,
  tests:['tests/integration/irsim-faults.test.ts','tests/integration/irsim-batch.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'NO_PATH attention within 10 ticks of the leg start, never blocked/timeout; zero served',measurements:['sampled-trajectory'],invariants:[...FOOD,'no-false-arrival']},
 {id:'IR-FD04-blocked',title:'A person stands on the destination handoff on the IR-SIM 2D plant: blocked, never no_path (FD04-blocked business template)',requirementIds:['FD-04','SIM-10'],runnerScenarios:['IR-FD04-blocked'],fixtures:['robotics/navigation-2d/fixtures/serve-demo-v1/serve-project.json'],cell:false,
  tests:['tests/integration/irsim-faults.test.ts','tests/integration/irsim-batch.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'blocked no earlier than the no-progress window and before the goal deadline; zero served; no contact with the person',measurements:['sampled-trajectory','actor-schedule'],invariants:[...FOOD,'no-false-arrival']},
 {id:'IR-FD07',title:'Two robots with distinct drives and LiDARs take turns through a reserved aisle on the IR-SIM 2D plant (FD07 business template; movers serialized by the source)',requirementIds:['FD-07','SIM-06','SIM-10'],runnerScenarios:['IR-FD07'],fixtures:['robotics/navigation-2d/fixtures/serve-demo-v1/serve-fleet-project.json'],cell:false,
  tests:['tests/integration/irsim-fleet.test.ts','tests/integration/irsim-batch.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'source-driven: the venue-movement reservation moves one robot at a time, so the aisle zone is reserved and released per leg (footprint inside only while granted, release after a whole-footprint exit, renewed, no TTL release) but never contended here; both robots move and deliver within 12,000 ticks; the customer walks away from both routes (schedule applied, no contact; not an avoidance test). Zone contention is proven only by the campaign-only contention rig IR-RIG-ZONE (goals given to the controller directly, no missions)',
  measurements:['sampled-trajectory','zone-reservations','robot-separation'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'WB-FD07',title:'Two robots with distinct drives and LiDARs take turns through a reserved aisle on the Webots 3D plant (FD07 business template; movers serialized by the source)',requirementIds:['FD-07','SIM-06','SIM-10'],runnerScenarios:['WB-FD07'],fixtures:['robotics/simulation-3d/fixtures/serve-3d-v1/serve-3d-fleet-project.json'],cell:false,
  tests:['tests/integration/webots-fleet.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'source-driven: the venue-movement reservation moves one robot at a time, so the aisle zone is reserved and released per leg (footprint inside only while granted, release after a whole-footprint exit, renewed, no TTL release) but never contended here; both robots move and deliver within 12,000 ticks; there is no scripted customer on this plant. R1 has no contention rig for Webots: the venue-movement serialization is the only thing that keeps the robots apart in the aisle',
  measurements:['sampled-trajectory','zone-reservations','robot-separation'],invariants:[...FOOD,'no-false-arrival','parked-not-charging']},
 {id:'CAMPAIGN-FD02-FD07-BV01-BV03',title:'Concurrent food, corridor and coffee deliveries sharing robots and the cell',requirementIds:['FD-01','FD-07','BV-01','BV-02','BV-07','SIM-10'],runnerScenarios:['CAMPAIGN-FD02-FD07-BV01-BV03'],fixtures:[R,CUP,'tests/fixtures/digital-twin/campaigns/food-beverage.json'],cell:true,
  tests:[MIX('the versioned food, corridor and coffee campaign executes both AMRs and queues the second coffee job without sharing a cup'),'tests/unit/lab-sil-cli.test.ts'],
  backendSupport:amr,oracle:'drinks count as served only after the final handoff; queue, travel, human wait and cell busy measured apart',measurements:PHYS,invariants:BEV},
 {id:'ARM-TEACH01',title:'Manual teach session on the simulated arm',requirementIds:['TCH01','TCH02','TCH03','TCH04','TCH07'],runnerScenarios:['ARM-TEACH01'],fixtures:['robotics/simulation-mujoco/fixtures/arm-teach-v1/arm-teach-policy-v1.json'],cell:false,
  tests:['tests/unit/arm-teach-session.test.ts','tests/unit/arm-teach-program.test.ts'],backendSupport:business,oracle:'bounded jog and custody-checked taught jobs on the mock arm',measurements:[],invariants:[]},
 {id:'MJ-ARM-TEACH01',title:'MuJoCo teach session definition pending plant integration',requirementIds:['TCH01','TCH05'],runnerScenarios:['MJ-ARM-TEACH01'],fixtures:['robotics/simulation-mujoco/fixtures/arm-teach-v1/arm-teach-policy-v1.json'],cell:false,
  tests:['tests/unit/arm-teach-policy.test.ts'],backendSupport:{mock:false,simulation:false,hardware:false},oracle:'the definition is registered and withheld from runnable scenarios until the MuJoCo teach plant has passed T6',measurements:[],invariants:[]},
 {id:'ARM-PP01',title:'Arm cell alone: two pick-and-place cycles onto a receiver stand-in on the mock arm, no order and no AMR',requirementIds:['TA-01','TA-02','TA-03','TX-03'],runnerScenarios:['ARM-PP01'],fixtures:['robotics/simulation-mujoco/fixtures/arm-cell-v1/project.json'],cell:false,
  tests:['tests/unit/armtask-runner-mock.test.ts'],backendSupport:business,oracle:'a job is completed only on the plant evidence for it, never on program completion; the first failed or unknown job ends the run and the rest stay skipped',measurements:[],invariants:[]},
 {id:'MJ-ARM-PP01',title:'Arm cell alone on the MuJoCo xArm 6: the same two cycles with a contact grip (ARM-PP01 template), not calibrated',requirementIds:['TA-01','TA-02','TA-03','TX-03'],runnerScenarios:['MJ-ARM-PP01'],fixtures:['robotics/simulation-mujoco/fixtures/arm-cell-v1/project.json'],cell:false,
  tests:['tests/integration/mujoco-arm-task.test.ts'],backendSupport:{mock:false,simulation:true,hardware:false},oracle:'a job is completed only on the plant evidence for it (grip by contact, release observed on the receiver), never on program completion; a lost worker leaves the job unknown, never resent',
  measurements:['arm-tracking','arm-collision'],invariants:[]},
];
export interface MatrixIssue {id:string;code:string}
export function validateMatrix(rows:readonly MatrixRow[],o:{exists(path:string):boolean}):{ok:boolean;issues:MatrixIssue[]}{
 const issues:MatrixIssue[]=[],seen=new Set<string>();
 for(const r of rows){
  if(seen.has(r.id))issues.push({id:r.id,code:'DUPLICATE_ID'});seen.add(r.id);
  if(!r.requirementIds.length)issues.push({id:r.id,code:'NO_REQUIREMENTS'});
  if(!r.tests.length)issues.push({id:r.id,code:'NO_TESTS'});
  if(r.backendSupport.simulation&&!r.measurements.length)issues.push({id:r.id,code:'ZERO_MEASUREMENTS'});
  for(const s of r.runnerScenarios)if(!scenarioRegistry.has(s))issues.push({id:r.id,code:`UNKNOWN_RUNNER_SCENARIO:${s}`});
  if(!r.cell&&r.runnerScenarios.some(s=>scenarioRegistry.get(s)?.coffee))issues.push({id:r.id,code:'CELL_REQUIRED_BY_RUNNER_SCENARIO'});
  for(const f of new Set(r.tests.map(t=>t.split('::')[0]!)))if(!o.exists(f))issues.push({id:r.id,code:`TEST_FILE_MISSING:${f}`});
 }
 return {ok:!issues.length,issues};
}
const BACKENDS:Record<'mock'|'simulation',{amr:string;cell:string[]}>={mock:{amr:'mock_amr',cell:['mock_coffee','mock_arm']},simulation:{amr:'gazebo_nav2',cell:['linuxcnc_sim','coffee_io_sim']}};
/** The one formula every admission level uses (matrix, SIL preflight, orchestrator, Lab fixture): the AMR backend, plus the cell when the scenario/row needs it. A set may offer more. */
const needsCell=(target:ScenarioDefinition|MatrixRow)=>'cell' in target?target.cell:!!target.coffee;
export interface BackendResolution {ok:boolean;required:string[];reasonCodes:string[]}
const ownedScenarios=(target:ScenarioDefinition|MatrixRow)=>'runnerScenarios' in target?[target.id,...target.runnerScenarios]:[target.id];
/** An armTask scenario, or the matrix row owning one: an arm and no AMR. */
const isArmTask=(target:ScenarioDefinition|MatrixRow)=>'runnerScenarios' in target?target.runnerScenarios.some(id=>!!scenarioRegistry.get(id)?.armTask):!!target.armTask;
/** IR-*, WB-*, MJ-* and armTask scenarios run only on a set that lists them; the legacy mode formula never maps them onto mock or Gazebo backends. */
const providerVariant=(target:ScenarioDefinition|MatrixRow)=>isArmTask(target)||ownedScenarios(target).some(id=>/^(IR|WB|MJ)-/.test(id));
/**
 * Non-throwing form of requiredBackends. Without a set id the answer is the legacy mode formula. With one, the set must exist and match the mode (no fallback);
 * engineering sets (those declaring scenarioIds) must support the scenario and supply every role it needs; legacy sets keep the legacy formula.
 */
export function resolveBackends(target:ScenarioDefinition|MatrixRow,mode:'mock'|'simulation',backendSetId?:string,catalog:CapabilityCatalog=defaultCatalog):BackendResolution{
 const fail=(code:string):BackendResolution=>({ok:false,required:[],reasonCodes:[code]});
 const legacy=():BackendResolution=>providerVariant(target)?fail('SCENARIO_UNSUPPORTED_BY_SET'):{ok:true,required:[BACKENDS[mode].amr,...needsCell(target)?BACKENDS[mode].cell:[]],reasonCodes:[]};
 if(backendSetId===undefined)return legacy();
 const set=Object.hasOwn(catalog.sets,backendSetId)?catalog.sets[backendSetId]:undefined;
 if(!set)return fail('BACKEND_SET_UNKNOWN');
 if(set.mode!==mode)return fail('MODE_BACKEND_MISMATCH');
 if(!set.scenarioIds)return legacy();
 if(target.id==='MJ-ARM-TEACH01')return fail('MUJOCO_TEACH_NOT_IMPLEMENTED');
 if(!ownedScenarios(target).some(id=>set.scenarioIds!.includes(id)))return fail('SCENARIO_UNSUPPORTED_BY_SET');
 const roles=set.providers,cell=needsCell(target),only=isArmTask(target)?'arm' as const:'bench' in target?target.bench:undefined;
 // a bench or an arm task drives one plant: it needs the backend of that role only (an arm bench runs without the mobile provider, and the other way round)
 if(only){const id=roles?.[only];return id?{ok:true,required:[id],reasonCodes:[]}:fail('SCENARIO_BACKEND_MISSING');}
 if(!roles?.amr||cell&&(!roles.arm||!roles.coffee))return fail('SCENARIO_BACKEND_MISSING');
 return {ok:true,required:[roles.amr,...cell?[roles.arm!,roles.coffee!]:[]],reasonCodes:[]};
}
/** Backends a scenario needs. The two-argument form is the legacy mode-only answer; pass the backend set (and the server catalog) on every execution path. */
export function requiredBackends(target:ScenarioDefinition|MatrixRow,mode:'mock'|'simulation',backendSetId?:string,catalog?:CapabilityCatalog){
 const r=resolveBackends(target,mode,backendSetId,catalog);
 if(!r.ok)throw new Error(r.reasonCodes[0]);
 return r.required;
}
/** MJ-* scenarios exist for a runtime only once the operator turned the MuJoCo arm on (MEKONIQ_LAB_MUJOCO=1: the catalog's mujoco_arm is then no longer the MUJOCO_DISABLED entry).
 * Mobile additionally requires a live engineering-backed capability, preserving arm-only runtimes. With the flag off they are neither offered by /health nor admitted, so the runtime is what it was before R2a. */
export const scenarioOffered=(id:string,catalog:CapabilityCatalog=defaultCatalog)=>id==='MJ-ARM-TEACH01'?false:id==='MJ-CELL-BV01'?catalog.backends.some(b=>b.id==='mujoco_3d'&&b.installed)&&catalog.backends.some(b=>b.id==='mujoco_arm'&&b.installed):id==='MJ-FD01'||id==='MJ-TRAY01'||id==='MJ-BENCH-WHEEL'?catalog.backends.some(b=>b.id==='mujoco_3d'&&b.installed):!id.startsWith('MJ-')||catalog.backends.some(b=>b.id==='mujoco_arm'&&!b.reason?.startsWith('MUJOCO_DISABLED'));
export const offeredScenarios=(catalog:CapabilityCatalog=defaultCatalog)=>[...scenarioRegistry].filter(([id])=>scenarioOffered(id,catalog));
export type ScenarioGroup='arm'|'serve'|'joint';
/** The Lab's picker group (spec TA §6.5, T-D07), decided from set providers and fields definitions already have: arm-only work, then the AMR bench, then whatever some set runs with its arm provider ('joint'), else the serving robot. */
export function scenarioGroup(def:ScenarioDefinition,catalog:CapabilityCatalog=defaultCatalog):ScenarioGroup{
 if(def.armTask||def.bench==='arm')return 'arm';
 if(def.bench==='amr')return 'serve';
 return Object.entries(catalog.sets).some(([id,s])=>{if(s.mode==='hardware'||!s.providers?.arm)return false;const r=resolveBackends(def,s.mode,id,catalog);return r.ok&&r.required.includes(s.providers.arm);})?'joint':'serve';
}
export function scenarioGroups(catalog:CapabilityCatalog=defaultCatalog):Record<string,ScenarioGroup>{return Object.fromEntries(offeredScenarios(catalog).map(([id,def])=>[id,scenarioGroup(def,catalog)]));}
/** Health view: scenario id -> backend set id -> what that pairing needs. Only sets of a mode the scenario can run in are listed; an engineering simulation set that needs a compiled bundle
 * needs the engineering capability (the gateway's own create gate: scenarioIds and bundle!==false), a set that runs from the request's project (bundle:false) and a mock set never do. */
/** `armCell`: false when the runtime cannot read arm-cell-v1 from its arm task worker root, so a mock arm task (ARM-PP01) is unsupported with ARM_CELL_FIXTURE_UNAVAILABLE; absent = readable. */
export function requirementsByBackendSet(catalog:CapabilityCatalog=defaultCatalog,options:{engineering?:boolean;armCell?:boolean}={}):Record<string,Record<string,{supported:boolean;required:string[];reasonCodes:string[]}>>{
 return Object.fromEntries(offeredScenarios(catalog).map(([id,def])=>[id,Object.fromEntries(Object.entries(catalog.sets).filter(([,s])=>s.mode==='mock'||s.mode==='simulation').map(([setId,s])=>{if(s.scenarioIds&&s.mode!=='mock'&&s.bundle!==false&&!options.engineering)return [setId,{supported:false,required:[],reasonCodes:['ENGINEERING_CAPABILITY_REQUIRED']}];const r=resolveBackends(def,s.mode as 'mock'|'simulation',setId,catalog);return [setId,r.ok&&def.armTask&&s.mode==='mock'&&options.armCell===false?{supported:false,required:r.required,reasonCodes:['ARM_CELL_FIXTURE_UNAVAILABLE']}:{supported:r.ok,required:r.required,reasonCodes:r.reasonCodes}];}))]));
}
export interface Admission {status:'admitted'|'unavailable'|'unsupported';reasons:string[];required:string[];effects:never[]}
/**
 * Preflight only (server-side `available` from the capability catalog, never from a browser); it never schedules an effect. `id` is a registry
 * scenario (what actually runs) or a matrix row; a row owning runner scenarios needs their union, a row without one cannot be admitted as a run.
 */
export async function admitScenario(id:string,o:{mode:Mode;backendSetId:string;available:readonly string[];catalog?:CapabilityCatalog}):Promise<Admission>{
 const none:never[]=[],def=scenarioRegistry.get(id),row=scenarioMatrix.find(r=>r.id===id)??scenarioMatrix.find(r=>r.runnerScenarios.includes(id));
 if(!row)return {status:'unsupported',reasons:['SCENARIO_UNKNOWN'],required:[],effects:none};
 const runners=def?[def]:row.runnerScenarios.map(s=>scenarioRegistry.get(s)!).filter(Boolean);
 if(!runners.length)return {status:'unsupported',reasons:['NO_RUNNER_SCENARIO'],required:[],effects:none};
 const mode=o.mode;
 if(mode==='hardware'||!row.backendSupport[mode])return {status:'unsupported',reasons:[`MODE_UNSUPPORTED:${mode}`],required:[],effects:none};
 const sets=(o.catalog??defaultCatalog).sets,set=Object.hasOwn(sets,o.backendSetId)?sets[o.backendSetId]:undefined;
 if(!set)return {status:'unavailable',reasons:['BACKEND_SET_UNKNOWN'],required:[],effects:none};
 if(set.mode!==mode)return {status:'unavailable',reasons:['MODE_BACKEND_MISMATCH'],required:[],effects:none};
 const resolutions=runners.map(d=>resolveBackends(d,mode,o.backendSetId,o.catalog));
 if(resolutions.some(r=>!r.ok))return {status:'unavailable',reasons:[...new Set(resolutions.flatMap(r=>r.reasonCodes))],required:[],effects:none};
 const required=[...new Set(resolutions.flatMap(r=>r.required))],missing=required.filter(b=>!set.backends.includes(b)||!o.available.includes(b));
 return {status:missing.length?'unavailable':'admitted',reasons:missing.map(b=>`BACKEND_MISSING:${b}`),required,effects:none};
}
