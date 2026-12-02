// Builds the R6 offline sample (Lab public/samples/venue-report): the readiness venue of tests/support/venue.ts, its clearance for the Serve fixture on the default
// policy, and the readiness report with the fleet comparison of a recorded RDY03 run (LAB_R6_ARTIFACT_DIR=... vitest tests/integration/venue-irsim.test.ts -t RDY03).
//   pnpm exec tsx scripts/build-venue-sample.mts --fleet <fleet-comparison.json> --out <dir>
// The fleet must be of the same venue revision and world; buildReadinessReport refuses another. Nothing is edited by hand.
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {projectNavigationModel,robotHeightBandM} from '../packages/lab-runtime/src/engineering/navigation-model';
import {projectPhysicalModel} from '../packages/lab-runtime/src/engineering/physical-model';
import {defaultNavigationPolicy,NAVIGATION_SCHEMA_HASH} from '../packages/lab-runtime/src/v2/navigation2d/contracts';
import {hashJson} from '../packages/lab-runtime/src/v2/hash';
import {validateVenueReport} from '../packages/lab-runtime/src/engineering/contracts';
import {assessClearance} from '../packages/lab-runtime/src/venue/clearance';
import type {FleetComparisonV1} from '../packages/lab-runtime/src/venue/fleet';
import {projectVenueWorld} from '../packages/lab-runtime/src/venue/projection';
import {buildReadinessReport} from '../packages/lab-runtime/src/venue/report';
import {navigationFixture} from '../tests/support/navigation2d';
import {readinessVenue} from '../tests/support/venue';

const arg=(k:string)=>{const i=process.argv.indexOf(k);return i>0?process.argv[i+1]:undefined;};
const fleetFile=arg('--fleet'),out=arg('--out');
if(!fleetFile||!out){console.error('usage: build-venue-sample.mts --fleet FILE --out DIR');process.exit(2);}
const venue=readinessVenue(),fleet=JSON.parse(await readFile(resolve(fleetFile),'utf8')) as FleetComparisonV1;
if(fleet.single.world.hash!==hashJson(projectVenueWorld(venue).world))throw new Error('FLEET_VENUE_MISMATCH: the fleet comparison was recorded on another venue world');
const policy=defaultNavigationPolicy(),{input}=navigationFixture('serve'),ph=projectPhysicalModel(input,'amr-1',NAVIGATION_SCHEMA_HASH);
const report=buildReadinessReport(venue,assessClearance(venue,projectNavigationModel(ph,policy),policy,robotHeightBandM(ph)),fleet,null);
const check=validateVenueReport(report);if(!check.ok)throw new Error(`REPORT_INVALID ${JSON.stringify(check.problems)}`);
await mkdir(resolve(out),{recursive:true});
await writeFile(join(resolve(out),'venue.json'),JSON.stringify(venue,null,1)+'\n');
await writeFile(join(resolve(out),'report.json'),JSON.stringify(report,null,1)+'\n');
console.log(`venue ${venue.digest}\nreport ${report.digest}`);
