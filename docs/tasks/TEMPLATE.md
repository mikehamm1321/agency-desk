# AD-xxx: <Title>

Created <date> · Agent: <Code worker | Verifier | Researcher>, <model> · Size: <S | M | L> · Status: ready

## Objective
<One paragraph: what this card produces and why.>

## Owns
- `path/one/**`
- `path/two/file.ts`

## Inputs
- `packages/core/src/contracts/<file>.ts`
- <other files to read, by path>

## Output
<What exists when done: files, scripts, tests.>

## Done when
- [ ] <checkable criterion>
- [ ] `node scripts/check.mjs` passes

## Verify
```sh
node scripts/check.mjs
```

## Budget
<S: 100k | M: 250k | L: 500k> tokens. Stop and report at the budget or after three failed tries at one problem.

## Progress
<!-- Worker keeps this current: what is done, what is next, what failed and why. -->
