# Writing a skill

- **Frontmatter is a security surface.** `allowed-tools` on a `SKILL.md` instructs an agent with
  write access to five repositories. An over-broad line here is this repo's equivalent of an RCE.
  `securityReview.triggerPattern` in `.claude/workflow.json` covers every skill `.md` for that
  reason. Grant the narrowest set that works — compare `file-ticket`'s frontmatter against the
  pipeline skills that genuinely need `Bash(*)`.
- **The name says who starts it.** No prefix: a person types it. `loop-`: the dispatcher fires it.
  `nightly-`: the scheduled run. `shared-`: other skills read it. Every prefixed skill carries
  `user-invocable: false`, so the `/` menu and `/workflow-help` hold only what a person can type.
- **`disable-model-invocation: true` unless the skill is a helper**, so nothing fires on a stray
  phrase. Only the `shared-` helpers omit it, and `nightly-release`, which people ask for in their own words. So does
  `finalize-pr`, alone among the skills that push: a session that cannot reach it hand-rolls
  `gh pr create` and skips the whole pipeline, so it stays model-invocable, held narrow by its
  description and a pre-flight exit instead.
  (why: docs/why.md#finalize-pr-is-the-one-model-invocable-pipeline)
- **A skill with both flags cannot be invoked at all.** Another skill reads its file by path:
  `${CLAUDE_PLUGIN_ROOT:-<claude-workflow>/workflow}/skills/<name>/SKILL.md`. A skill a
  person types uses `../<name>/SKILL.md`, from its own base directory: its `allowed-tools` grant
  no plain shell, so nothing there expands the variable.
- **A description is what a person sees in the menu.** Its first sentence says in plain words what
  they get, in 140 characters at most. `help.test.mjs` holds it to that.
- **Write for one busy reader.** The loop's register lives in `shared-start-run/SKILL.md` *Budgets and
  register*, and applies to skill bodies as much as to what they emit.
- **The rule lives in the skill. The story lives in [`docs/why.md`](../../docs/why.md).** Move a
  retrospective justification one hop away: add a heading in `docs/why.md` named after the rule,
  and cite it as `(why: docs/why.md#anchor)`. Only for a reason the rule does not show: a decision, a
  surprising platform fact, or a failure nobody would guess.
  **Never let a story be a rule's only statement.** Check that the instruction survives inline as
  an imperative before you move the narrative.
