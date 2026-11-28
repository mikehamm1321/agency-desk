# Synthetic recordings: NOT model output

Every `*.json` file here is a **synthetic** reply, written by `test/tools/make-synthetic.ts` from the expected values
of the made-up sample forms (`tests/fixtures/forms/samples/`). No model produced them and no API was called. They
exist so the reader's pipeline, comparison, code checks and error paths can be tested before an API key exists.

Each file is one reply, named by its request key (a hash of model, prompt version and text, file hash, schema,
purpose, page, read 1 or 2, and max_tokens). Each has `"synthetic": true`, a `scenario`, and a message id starting
`msg_synthetic_`. Usage numbers are invented, so costs computed from them are not real costs.

Most files are two correct reads. A few are built to fail on purpose:

| File | Scenario | What it exercises |
|---|---|---|
| w2-001.photo-1.jpg | read2_wrong_box2 | the second read gets one digit wrong: `reads_disagree` |
| w2-004.photo-1.jpg | read2_drops_box14a_row | the second read misses a group row |
| 1098-001.photo-2.jpg | both_unreadable_box2 | both reads mark a box `unreadable` |
| 1099misc-001.photo-1.jpg | both_letter_O_in_amount | an amount with a letter O: `not_parsed` |
| 1099int-002.photo-1.jpg | both_same_wrong_box1 | both reads agree on a wrong value: a silent error |
| 1099r-001.photo-2.jpg | read1_max_tokens_then_ok | read 1 cut off at max_tokens, retried with more room |
| 1099k-001.pdf | read2_served_by_fallback | read 2 served by the server-side fallback model |
| 1095a-002.photo-1.jpg | read2_refusal | a refused read: the form goes to manual entry |
| id-002.photo-2.jpg | classify_refusal | a refused classification: the file goes to manual entry |

Regenerate after changing a prompt, a schema, the model or the pipeline's requests (a test fails until you do):

```sh
node packages/extract/test/tools/make-synthetic.ts
```

Real replies, recorded with `RECORD=1` or `node scripts/eval-extract.mjs --live --max-usd N` (made-up fixtures only,
after Michael approves the budget), go in `packages/extract/recordings/` and take precedence over these in replay.
