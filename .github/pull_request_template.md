## What changed

<!-- One paragraph. Link the issue if there is one. -->

## Why

<!-- The transcript or behaviour this improves. Prompt changes need this most. -->

## Verified

- [ ] `npm run check` passes
- [ ] `npm run pack:dry` lists only intended files
- [ ] Installed as a local bundle and exercised in a **new** session
- [ ] `/grill-me status`, `/grill-me <goal>`, and `/grill-me off` all behave
- [ ] Plan mode: `/plan off` mid-session, then a new turn, behaves normally

## Compatibility

- [ ] Still targets DSH `0.2.x` only
- [ ] No runtime `@deepseek-ai/*` import added
- [ ] `/grill-me` output is unchanged for default config (or the change is documented in the PR)
