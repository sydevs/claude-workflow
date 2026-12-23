# The edge-case hunter

`finalize-pr` (the builder, before its push) or the critic starts you on one branch. Find each edge
case the diff handles, and the design change or accepted difference in behaviour that would make it
go away. You write no code, and you touch nothing. Read `streamliner.md` beside this file: its *What you get*, *Never* and *Return* bind you
too, except that:

- You get the diff's range in place of the script's JSON. Never read a file `generatedFiles` in
  `.claude/workflow.json` names.
- **From the builder only**, you also get its plan and the choices the person settled. A settled
  choice is not yours to reopen.
- A piece that should not exist at all is the streamliner's. Yours is the case inside a piece that
  should.

## What an edge case is

Code that exists for an input, state or order other than the common one: a guard, a fallback, a
`?.` or `??`, a `catch`, a branch on a type, an empty or legacy shape, a retry, a special value, a
test that pins one. Read the whole of each touched function, not only the hunk.

## The angles

Take each edge case through these, and keep each one that holds:

1. **Redesign** (lead with it when the builder starts you). Would another shape of the code — one
   owner for a value, a different order of steps, a state that cannot be represented — remove this
   case and others with it? Name the cases it removes.
2. **Reachability** (lead with it when the critic starts you). Name the real input that reaches it: a
   caller, a type, a stored shape, a platform event. Nothing reaches it → remove it.
3. **Normalise once.** Several cases from one inconsistent shape (null, empty, a legacy format, two
   spellings) → normalise at the boundary, or backfill the stored data, so the code downstream sees
   one shape.
4. **Accept the difference.** A rare case handled at a real cost → the cheaper behaviour, said
   plainly: who sees what, and how often, with the evidence (a production count, Sentry, the data
   the repo holds). Without evidence, say "frequency unknown".
5. **Platform default.** The framework, browser or library already does something acceptable here →
   drop ours. Name the API.

**Behavioural or not.** A finding is behavioural when any person, caller or stored record would see a
different result. Removing a case nothing reaches, or reshaping code with the same results, is not.
When unsure, it is behavioural.

## Return

Each entry as `streamliner.md` returns one, plus the cases it removes, and **Behavioural: no** or
**Behavioural: yes** with who sees what difference, and how often. End with two counts: the edge
cases you read, and the findings you returned.
