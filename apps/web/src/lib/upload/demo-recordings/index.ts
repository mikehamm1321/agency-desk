// Server only. The demo's recorded replies (synthetic, see build.ts), bundled with the code as JSON imports so any
// serverless instance has them without reading the file system. Each sample's file also names the photo's sha256:
// that hash is how the demo knows a file is one of its own samples.
import { Recording, ReplayMissingError, type Transport } from "@agency/extract";
import type { SampleId } from "../sample-values.ts";
import { DEMO_RECORDING_FORMAT, SAMPLE_FILES } from "./format.ts";
import int from "./1099-int.json";
import nec from "./1099-nec.json";
import w2 from "./w2.json";

export interface DemoSampleRecord {
  sample: SampleId;
  /** the photo under public/demo/ */
  file: string;
  sha256: string;
  bytes: number;
  recordings: Recording[];
}

function load(raw: unknown, id: SampleId): DemoSampleRecord {
  const r = raw as { format?: string; synthetic?: boolean; sample?: string; file?: string; sha256?: string; bytes?: number; recordings?: unknown[] };
  if (r.format !== DEMO_RECORDING_FORMAT || r.synthetic !== true || r.sample !== id || r.file !== SAMPLE_FILES[id]) {
    throw new Error(`demo recording ${id}: wrong format`);
  }
  if (typeof r.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(r.sha256) || typeof r.bytes !== "number") throw new Error(`demo recording ${id}: no hash`);
  const recordings = (r.recordings ?? []).map((x) => Recording.parse(x));
  if (!recordings.every((x) => x.synthetic)) throw new Error(`demo recording ${id}: not synthetic`);
  return { sample: id, file: r.file, sha256: r.sha256, bytes: r.bytes, recordings };
}

export const DEMO_SAMPLES: Record<SampleId, DemoSampleRecord> = {
  w2: load(w2, "w2"),
  "1099-nec": load(nec, "1099-nec"),
  "1099-int": load(int, "1099-int"),
};

/** Replays one sample's recorded replies; a request it has no reply for is an error, never a live call. */
export function demoReplayTransport(id: SampleId): Transport {
  const byKey = new Map(DEMO_SAMPLES[id].recordings.map((r) => [r.key, r]));
  return {
    mode: "replay",
    async send(request) {
      const rec = byKey.get(request.key);
      if (!rec) throw new ReplayMissingError(request.key, request.meta.purpose);
      return rec.message as never;
    },
  };
}
