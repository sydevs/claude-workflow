# Writing a skill

- **Frontmatter is a security surface.** `allowed-tools` on a `SKILL.md` instructs an agent with
  write access to five repositories. An over-broad line here is this repo's equivalent of an RCE.
  `securityReview.triggerPattern` in `.claude/workflow.json` covers every skill `.md` for that
  reason. Grant the narrowest set that works — compare `file-ticket`'s frontmatter against the
  pipeline skills that genuinely need `Bash(*)`.
- **`disable-model-invocation: true` unless the skill is a helper.** Every user- or
  routine-invoked skill carries it, so nothing fires on a stray phrase. Only helpers invoked *by*
  other skills omit it, and `dev-server`. So does `finalize-pr`, alone among the skills that push:
  a session that cannot reach it hand-rolls `gh pr create` and skips the whole pipeline, so it
  stays model-invocable, held narrow by its description and a pre-flight exit instead.
  (why: docs/why.md#finalize-pr-is-the-one-model-invocable-pipeline)
- **Write for one busy reader.** The loop's register (lead with the outcome, shorten by leaving
  things out) lives in `start-run/SKILL.md` *Budgets and register*, and applies to skill bodies
  as much as to what they emit.
- **The rule lives in the skill. The story lives in [`docs/why.md`](../../docs/why.md).** Move a
  retrospective justification one hop away: add a heading in `docs/why.md` named after the rule,
  and cite it as `(why: docs/why.md#anchor)`.
  **Never let a story be a rule's only statement.** Check that the instruction survives inline as
  an imperative before you move the narrative.
