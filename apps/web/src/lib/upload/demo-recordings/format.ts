// The demo recordings' file format and which photo each sample is (apps/web/public/demo/). Shared by build.ts and
// index.ts.
import type { SampleId } from "../sample-values.ts";

export const DEMO_RECORDING_FORMAT = "agency-demo-recording/1";

export const SAMPLE_FILES: Record<SampleId, string> = { w2: "w2.jpg", "1099-nec": "1099-nec.jpg", "1099-int": "1099-int.jpg" };
