// Generated from robotics/bench/schemas/bench-record-v1.schema.json (sha256 f6fcd70ae93f670d7cf4a60c29506a6a31b87c30383029202a99b6177e9fd0b8). Run scripts/sync-engineering-contracts.mjs.
export type Digest = string;

export interface BenchRecordV1 {
  schemaVersion: 1;
  documentType: 'bench-record';
  accepted: false;
  hardwareValidated: false;
  controlAuthority: false;
  candidateId: string;
  sourceCommit: string;
  host: {
    os: string;
    kernel: string;
    cpu: string;
    nicDriver: string | null;
    nicMacSha256: Digest | null;
    python: string;
    pysoem: string | null;
    node: string;
    testLevel: 'protocol_double' | 'hardware';
  };
  worker: {
    protocol: 'mekoniq-bench/1';
    version: string;
    busBackend: 'sim' | 'soem';
    lockSha256: Digest | null;
  };
  kit: {
    id: string;
    revision: number;
    digest: Digest;
  };
  parts: {
    identity: {
      manifestSha256: Digest;
      kitDigest: Digest;
      provenance?: PartProvenance;
    } | null;
    conformance: {
      manifestSha256: Digest;
      kitDigest: Digest;
      provenance?: PartProvenance;
    } | null;
    measure: {
      manifestSha256: Digest;
      kitDigest: Digest;
      provenance?: PartProvenance;
    } | null;
    sensors: {
      manifestSha256: Digest;
      kitDigest: Digest;
      provenance?: PartProvenance;
    } | null;
    compare: {
      manifestSha256: Digest;
      kitDigest: Digest;
      provenance?: PartProvenance;
    } | null;
  };
  policyDigest: Digest;
  conditions: {
    shaftLoad: 'bare' | 'marker_disc';
    busMode: 'csv' | 'pv';
    cycleMs: 1 | 2 | 4;
    sync: string;
  };
  devices: {
    deviceId: string;
    profileId: string;
    vendorId: string;
    productCode: string;
    revision: string;
    serial: string;
    firmware: string | null;
  }[];
  deviations: {
    id: string;
    text: string;
  }[];
  cases: {
    [k: string]: {
      status: 'tested' | 'failed' | 'not_run' | 'unsupported_by_device';
      reason: string | null;
      session: string | null;
      artifacts: string[];
    };
  };
  gates: {
    [k: string]: {
      status: 'tested' | 'failed' | 'not_run' | 'blocked_external';
      accepted: false;
    };
  };
  closures: {
    ruleId: string;
    path: string;
    result: 'confirmed' | 'contradicted' | 'not_measured';
    caseId: string | null;
    observed: string | null;
  }[];
  measurements: {
    id: string;
    value: number;
    unit: string;
    uncertaintyAbs: number;
    caseId: string;
    n: number;
    part: 'identity' | 'conformance' | 'measure' | 'sensors' | 'compare';
  }[];
  externalGates: {
    'G-SAFE1': {
      status: 'blocked_external';
      accepted: false;
    };
  };
  artifacts: {
    path: string;
    sha256: Digest;
    bytes: number;
  }[];
}
/**
 * P6 of bench plan 02: what ran a part, written when the part is written (cli-flow); the assembly and readback compare it across parts and with sourceCommit.
 */
export interface PartProvenance {
  sourceCommit: string;
  sourceDirty: boolean;
  machineSha256: Digest;
  writtenAt: string;
  /**
   * @maxItems 4
   */
  workers: {
    role: 'bus' | 'sensors';
    protocol: 'mekoniq-bench/1';
    version: string;
    backend: 'sim' | 'soem';
    python: string;
    pysoem: string | null;
    lockSha256: Digest | null;
    kitSha256: Digest;
  }[];
}

export const benchRecordSchema = {"$schema":"http://json-schema.org/draft-07/schema#","$id":"mekoniq.bench-record.v1","title":"BenchRecordV1","type":"object","additionalProperties":false,"properties":{"schemaVersion":{"const":1},"documentType":{"const":"bench-record"},"accepted":{"const":false},"hardwareValidated":{"const":false},"controlAuthority":{"const":false},"candidateId":{"type":"string","minLength":1,"maxLength":200,"pattern":"^[A-Za-z0-9][A-Za-z0-9._-]*$"},"sourceCommit":{"type":"string","minLength":1,"maxLength":200},"host":{"type":"object","additionalProperties":false,"properties":{"os":{"type":"string","minLength":1,"maxLength":200},"kernel":{"type":"string","minLength":1,"maxLength":200},"cpu":{"type":"string","minLength":1,"maxLength":200},"nicDriver":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]},"nicMacSha256":{"anyOf":[{"$ref":"#/definitions/Digest"},{"type":"null"}]},"python":{"type":"string","minLength":1,"maxLength":200},"pysoem":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]},"node":{"type":"string","minLength":1,"maxLength":200},"testLevel":{"enum":["protocol_double","hardware"]}},"required":["os","kernel","cpu","nicDriver","nicMacSha256","python","pysoem","node","testLevel"]},"worker":{"type":"object","additionalProperties":false,"properties":{"protocol":{"const":"mekoniq-bench/1"},"version":{"type":"string","minLength":1,"maxLength":200},"busBackend":{"enum":["sim","soem"]},"lockSha256":{"anyOf":[{"$ref":"#/definitions/Digest"},{"type":"null"}]}},"required":["protocol","version","busBackend","lockSha256"]},"kit":{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string","minLength":1,"maxLength":200},"revision":{"type":"integer","minimum":1},"digest":{"$ref":"#/definitions/Digest"}},"required":["id","revision","digest"]},"parts":{"type":"object","additionalProperties":false,"properties":{"identity":{"anyOf":[{"type":"object","additionalProperties":false,"properties":{"manifestSha256":{"$ref":"#/definitions/Digest"},"kitDigest":{"$ref":"#/definitions/Digest"},"provenance":{"$ref":"#/definitions/PartProvenance"}},"required":["manifestSha256","kitDigest"]},{"type":"null"}]},"conformance":{"anyOf":[{"type":"object","additionalProperties":false,"properties":{"manifestSha256":{"$ref":"#/definitions/Digest"},"kitDigest":{"$ref":"#/definitions/Digest"},"provenance":{"$ref":"#/definitions/PartProvenance"}},"required":["manifestSha256","kitDigest"]},{"type":"null"}]},"measure":{"anyOf":[{"type":"object","additionalProperties":false,"properties":{"manifestSha256":{"$ref":"#/definitions/Digest"},"kitDigest":{"$ref":"#/definitions/Digest"},"provenance":{"$ref":"#/definitions/PartProvenance"}},"required":["manifestSha256","kitDigest"]},{"type":"null"}]},"sensors":{"anyOf":[{"type":"object","additionalProperties":false,"properties":{"manifestSha256":{"$ref":"#/definitions/Digest"},"kitDigest":{"$ref":"#/definitions/Digest"},"provenance":{"$ref":"#/definitions/PartProvenance"}},"required":["manifestSha256","kitDigest"]},{"type":"null"}]},"compare":{"anyOf":[{"type":"object","additionalProperties":false,"properties":{"manifestSha256":{"$ref":"#/definitions/Digest"},"kitDigest":{"$ref":"#/definitions/Digest"},"provenance":{"$ref":"#/definitions/PartProvenance"}},"required":["manifestSha256","kitDigest"]},{"type":"null"}]}},"required":["identity","conformance","measure","sensors","compare"]},"policyDigest":{"$ref":"#/definitions/Digest"},"conditions":{"type":"object","additionalProperties":false,"properties":{"shaftLoad":{"enum":["bare","marker_disc"]},"busMode":{"enum":["csv","pv"]},"cycleMs":{"enum":[1,2,4]},"sync":{"type":"string","minLength":1,"maxLength":200}},"required":["shaftLoad","busMode","cycleMs","sync"]},"devices":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"deviceId":{"type":"string","minLength":1,"maxLength":200},"profileId":{"type":"string","minLength":1,"maxLength":200},"vendorId":{"type":"string","minLength":1,"maxLength":200},"productCode":{"type":"string","minLength":1,"maxLength":200},"revision":{"type":"string","minLength":1,"maxLength":200},"serial":{"type":"string","minLength":1,"maxLength":200},"firmware":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]}},"required":["deviceId","profileId","vendorId","productCode","revision","serial","firmware"]}},"deviations":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string","minLength":1,"maxLength":200},"text":{"type":"string"}},"required":["id","text"]}},"cases":{"type":"object","additionalProperties":{"type":"object","additionalProperties":false,"properties":{"status":{"enum":["tested","failed","not_run","unsupported_by_device"]},"reason":{"anyOf":[{"type":"string"},{"type":"null"}]},"session":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]},"artifacts":{"type":"array","items":{"type":"string"}}},"required":["status","reason","session","artifacts"]}},"gates":{"type":"object","additionalProperties":{"type":"object","additionalProperties":false,"properties":{"status":{"enum":["tested","failed","not_run","blocked_external"]},"accepted":{"const":false}},"required":["status","accepted"]}},"closures":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"ruleId":{"type":"string","minLength":1,"maxLength":200},"path":{"type":"string","minLength":1,"maxLength":200},"result":{"enum":["confirmed","contradicted","not_measured"]},"caseId":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]},"observed":{"anyOf":[{"type":"string"},{"type":"null"}]}},"required":["ruleId","path","result","caseId","observed"]}},"measurements":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"id":{"type":"string","minLength":1,"maxLength":200},"value":{"type":"number"},"unit":{"type":"string","minLength":1,"maxLength":200},"uncertaintyAbs":{"type":"number","minimum":0},"caseId":{"type":"string","minLength":1,"maxLength":200},"n":{"type":"integer","minimum":1},"part":{"enum":["identity","conformance","measure","sensors","compare"]}},"required":["part","id","value","unit","uncertaintyAbs","caseId","n"]}},"externalGates":{"type":"object","additionalProperties":false,"properties":{"G-SAFE1":{"type":"object","additionalProperties":false,"properties":{"status":{"enum":["blocked_external"]},"accepted":{"const":false}},"required":["status","accepted"]}},"required":["G-SAFE1"]},"artifacts":{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"path":{"type":"string","minLength":1,"maxLength":200},"sha256":{"$ref":"#/definitions/Digest"},"bytes":{"type":"integer","minimum":0}},"required":["path","sha256","bytes"]}}},"required":["schemaVersion","documentType","accepted","hardwareValidated","controlAuthority","candidateId","sourceCommit","host","worker","kit","parts","policyDigest","conditions","devices","deviations","cases","gates","closures","measurements","externalGates","artifacts"],"definitions":{"Digest":{"type":"string","pattern":"^[0-9a-f]{64}$"},"PartProvenance":{"type":"object","additionalProperties":false,"description":"P6 of bench plan 02: what ran a part, written when the part is written (cli-flow); the assembly and readback compare it across parts and with sourceCommit.","properties":{"sourceCommit":{"type":"string","pattern":"^[0-9a-f]{7,64}$"},"sourceDirty":{"type":"boolean"},"machineSha256":{"$ref":"#/definitions/Digest"},"writtenAt":{"type":"string","minLength":1,"maxLength":40},"workers":{"type":"array","maxItems":4,"items":{"type":"object","additionalProperties":false,"properties":{"role":{"enum":["bus","sensors"]},"protocol":{"const":"mekoniq-bench/1"},"version":{"type":"string","minLength":1,"maxLength":200},"backend":{"enum":["sim","soem"]},"python":{"type":"string","minLength":1,"maxLength":200},"pysoem":{"anyOf":[{"type":"string","minLength":1,"maxLength":200},{"type":"null"}]},"lockSha256":{"anyOf":[{"$ref":"#/definitions/Digest"},{"type":"null"}]},"kitSha256":{"$ref":"#/definitions/Digest"}},"required":["role","protocol","version","backend","python","pysoem","lockSha256","kitSha256"]}}},"required":["sourceCommit","sourceDirty","machineSha256","writtenAt","workers"]}}};
