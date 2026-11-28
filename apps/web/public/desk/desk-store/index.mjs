// Desk store (AD-022). See store.mjs for the principle: the work list is stored, record details are only read.
export { createDeskStore, cleanPatch, DeskStoreError, PATCH_KEYS, WORK_STATUS, CHECK_STATUS, WORK_TYPES } from "./store.mjs";
export { createMockBackend, demoNow, MOCK_STATE_KEY } from "./mock.mjs";
export { openDesk, backendMode } from "./desk.mjs";
export { LISTS, refKey, DEMO_TODAY } from "./demo-data.mjs";
import * as codecs from "./codecs.mjs";
export { codecs };
export { demoDetails, demoWork } from "./demo-data.mjs";
