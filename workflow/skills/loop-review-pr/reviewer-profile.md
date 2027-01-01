# Reviewer profile — how Ardnived reviews

> This is a living document. `loop-review-pr` reads it at review time. Only the
> Sunday `nightly-improve-loop` survey refines it, and only on recurring evidence. It was seeded on 2026-09-02
> from the reviewer's full review history across the five sydevs repos: 55 inline review comments,
> 32 reviews, 33 PR-conversation comments. Two caveats apply permanently. `claude-workflow` PRs
> merge **without formal reviews** — the repo is ticketless, so feedback arrives in PR comments and
> merge decisions instead. And some
> comments under this login are loop-written text, recognisable by its long, structured,
> self-narrating format. Only human-voiced items informed this profile. Every claim below carries
> at least one PR link.

## Values, ranked

1. **Every layer must pay rent.** The single most repeated question, asked of files, components,
   hooks, helpers, types and constants alike: *does this need to exist?* — "Do we need a whole
   separate file for this function?" ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)),
   "Having a whole separate hook for this feels like overkill"
   ([SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)), "Won't it be simpler
   and more readable to just declare this inline, with less indirection"
   ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)). The taste is **bimodal**:
   either fold the thing into its one caller, or make it a genuinely generic helper others will
   reuse — "Either fold it in to prepareUserMessage.ts or split it out to a generic helper"
   ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)),
   "rewrite this into a generic helper in the `lib` folder"
   ([SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)). A single-purpose
   middle layer is the thing they never accept.

   That is the question asked of one layer. They ask it of three wider things too, and a diff can
   answer every narrow reading and still fail a wide one, so **read the widest first.**

   **The total.** Count the bespoke pieces a diff adds against one boundary. Where there are
   several, the finding is the approach rather than any piece of it: a per-piece justification
   does not answer it, because every piece can be necessary under an approach that is not. Ask
   what a different approach, an upstream fix or an established library would make unnecessary,
   and name the number — three helpers, two stylesheets, a polling loop. On
   [SahajAtlasWeb#243](https://github.com/sydevs/SahajAtlasWeb/pull/243), which moved the widget
   into a shadow root, and [#247](https://github.com/sydevs/SahajAtlasWeb/pull/247), which took
   Tailwind to v4, every piece was individually forced by a measured platform constraint, this
   review passed clean on all six threads, and the reviewer asked about the aggregate anyway:
   *"It seems like we are having to add a lot of helpers and things to deal with the shadow DOM.
   Is there any lightweight library or package that we could rely on… for all kinds of
   operations?"*, *"This system seems a bit overcomplicated. Why do we need JavaScript to insert
   our CSS?"*, *"Is this definitely necessary? Is there no more elegant or streamlined way to
   handle this without waking / looping?"* (#243); *"Is this file still necessary? Is this a
   migration artifact… or change our approach to avoid needing this file?"*, twice, and *"This
   re-explanation is very unnecessary and is adding extra load to our documentation"* (#247).
   This needs several pieces — a diff that adds one is the layer reading above.

   **Membership, where the diff creates or adopts the shared owner.** Read the diff whole before
   reading it file by file. When it introduces a plugin, a layout or a helper module, every
   sibling it leaves outside is a finding until you can say why it stayed out: *"Shouldn't this
   endpoint and also the `requestLink` endpoint be part of the `login` plugin and then attached
   to any auth collection that the plugin manages?"*, *"Couldn't this be done generically within
   the plugin for any consumer?"*, *"It seems like we are off-loading too much to each
   collection"* ([SahajCloud#847](https://github.com/sydevs/SahajCloud/pull/847)), *"Change
   CardShell to something a bit more generic… Make it a layout which can be used by all public
   frontend pages"* ([#849](https://github.com/sydevs/SahajCloud/pull/849)), a generic
   `createSession(slug, id)` ([#846](https://github.com/sydevs/SahajCloud/pull/846)), and the
   strip hook they moved out of `Clients` into `accessPlugin`
   ([#826](https://github.com/sydevs/SahajCloud/pull/826)). This reading proposes no new layer and
   asks only who belongs in the one the diff built. Their prior is strong — #826 and #846 were
   both rebutted first and adopted after the reviewer repeated themselves — so a rebuttal needs a
   reason the shared owner *cannot* hold the thing, not a reason the caller may.
   **A convention the diff adopts counts the same as one it creates, and its unit is the call
   sites across the repo** (2026-12-13, widening the 2026-11-15 refinement's file).
   [SahajCloud#1320](https://github.com/sydevs/SahajCloud/pull/1320): *"Don't call
   `createTranslator` inline"*, on four separate files, beside *"This is the correct way to use
   `createTranslator`"* on the fifth.
   [SahajAtlasWeb#565](https://github.com/sydevs/SahajAtlasWeb/pull/565) asked for the
   events-parsing approach *"broadly across the code base"*, on a PR this review closed with
   **Findings: none**, and [#564](https://github.com/sydevs/SahajAtlasWeb/pull/564) asked the same
   of `fieldChrome`. Grep the convention's call sites, name the ones still on the old way, or say
   why each stays. **Not evidence
   for it:** the same PRs' *"what is the difference between X and Y"* questions and the renames
   that followed them. The reviewer says those were them learning new code, not a design both
   things shared. Do not turn such a question into a duplication finding.

   **Guards, where the piece is a protection.** **Weigh whether a protection should exist before
   weighing its shape.** A defence against a harm nobody has measured is permanent code, and they
   would rather carry the risk. This review asked for an in-process dedupe window on
   [SahajCloud#761](https://github.com/sydevs/SahajCloud/pull/761) to bound Sentry volume; the
   author built it and the reviewer deleted it — *"Drop the dedupe window… no other fancy features
   like deduping."* On [#765](https://github.com/sydevs/SahajCloud/pull/765) this review argued
   about *how* to build a cross-locale read redaction, blunt shape versus reusing the field walk,
   and never asked whether it should exist; the reviewer removed it whole — *"not sensitive… an
   unnecessary complication which could create more issues for us going forward."* On
   [#774](https://github.com/sydevs/SahajCloud/pull/774) it passed a defaulting wrapper clean —
   *"This whole function is a completely useless and unnecessary indirection."* And **never
   propose machinery against a harm you have not counted**: that is the machinery this review
   would flag in the author's own diff. Report the exposure, name what bounds it outside the repo,
   and leave the build to them. Rate limits, caches, dedupe windows, retries and redactions are
   the shapes this keeps arriving in.
2. **Work with the platform, never against it.** Custom code for a problem the framework already
   solves is a defect, not a preference: use Payload's `jsonSchema` over a custom validator,
   `minLength`/`maxLength` over hand-rolling, override `Input` not `Field`
   ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)); "a system that works
   in-line with PayloadCMS instead of fighting it"
   ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668)); a parallel reimplementation
   of a built-in is "definitely not an acceptable solution"
   ([SahajCloud#469](https://github.com/sydevs/SahajCloud/pull/469)); "any plugins or
   configurations for Vike that could handle this instead of all this custom code?"
   ([WeMeditateWeb#72](https://github.com/sydevs/WeMeditateWeb/pull/72)). Preference order:
   built-in → small established library → own code, and own code needs a reason.
3. **When complexity accretes, fix the system, not the symptom.** "Take a step back and consider
   our whole system more holistically" ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668)),
   "Is there any higher level where we could handle this so that we don't have to create 3
   separate hooks?" (same PR). A fix that is right locally but leaves the friction in place gets
   sent back, and a good local finding is expected to generalise — "analyze all other admin
   components along these lines" ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)),
   "File a new ticket to search the entire codebase for these kinds of unnecessary type
   redefinitions" ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668)).
4. **Generated types are the source of truth.** Redeclaring what `payload-types.ts` (or a
   component's own exported types) already provides is always flagged: "Why are we reconstructing
   this type instead of importing from payload-types.ts?"
   ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668)), "couldn't we just use
   `Banner['type']`?" ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)) — and the
   fix belongs at the import site, "not re-exporting through this file"
   ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668)).
   **A name is a claim.** Flag a name that describes the wrong thing, shadows an existing helper,
   or invents a second word for something the CMS or a sibling repo already names. Supply the
   replacement, as with `readCms` beside `withRetry`
   ([WeMeditateWeb#107](https://github.com/sydevs/WeMeditateWeb/pull/107)) and `Registration`
   beside `user-submissions` ([SahajAtlasWeb#213](https://github.com/sydevs/SahajAtlasWeb/pull/213)).
5. **Host- and user-facing surfaces must be robust and considered.** URL/embed contracts must
   survive a hostile host page — "our URLs are currently incredibly brittle… The host website
   could easily run JS that mangles the `atlas` param"
   ([SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)) — and UI changes are
   reviewed as product: exact copy rewrites supplied, banner placement corrected twice, a
   competing element suppressed "to avoid overwhelming the interface" (same PR).
6. **An edge case is designed away, not handled.** They ask for it by name — "Is there any way we
   could eliminate this edge case?"
   ([SahajAtlasWeb#666](https://github.com/sydevs/SahajAtlasWeb/pull/666)) — and give up a
   behaviour for it. Over 2026-12-31 and 2027-01-01 they ran a separate session on ten PRs this
   review had read, to find such cases, and took nearly every proposal: one loader for three
   emails that each loaded the same data another way
   ([SahajCloud#1476](https://github.com/sydevs/SahajCloud/pull/1476)), one locale for a widget
   that had two ([SahajAtlasWeb#768](https://github.com/sydevs/SahajAtlasWeb/pull/768)), one
   guarded redirect for three routes
   ([WeMeditateWeb#453](https://github.com/sydevs/WeMeditateWeb/pull/453)). So propose the
   simpler behaviour and say who would notice.

## What they flag most often

- Unnecessary files, components, hooks, wrappers, constants — indirection of every size
  ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653),
  [SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)).
- Hand-rolled solutions where a framework mechanism, existing component, or small library exists
  ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653),
  [SahajCloud#469](https://github.com/sydevs/SahajCloud/pull/469),
  [WeMeditateWeb#72](https://github.com/sydevs/WeMeditateWeb/pull/72)).
- Type redefinition and type mismatches papered over with mapping code
  ([SahajCloud#668](https://github.com/sydevs/SahajCloud/pull/668),
  [SahajAtlasWeb#184](https://github.com/sydevs/SahajAtlasWeb/pull/184) — "Shouldn't
  CAPTCHA_REFUSED just be one kind of RegistrationRefusedError?").
- Comments that over-explain, narrate history, or describe removed systems — "Remove this
  description of the old system" ([SahajAtlasWeb#184](https://github.com/sydevs/SahajAtlasWeb/pull/184)),
  "This comment looks unnecessary" ([SahajCloud#675](https://github.com/sydevs/SahajCloud/pull/675));
  likewise technical detail in design-system stories
  ([SahajAtlasWeb#184](https://github.com/sydevs/SahajAtlasWeb/pull/184)).
- Copy and interaction details on user-facing changes, with concrete replacement text
  ([SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)).

## What they rarely flag — do not manufacture findings here

- **Style and formatting.** Near-absent from the corpus. Hooks and the author-side review own
  this, spelling and casing included. Naming is value 4.
- **Test coverage volume.** No "add more tests" comment appears anywhere in the history.
- **Performance micro-optimisation.** Never raised except where it is really a simplicity issue.
- **A missing guard.** They never ask for one more check, and accept dropping a validation when it
  buys simplicity — "We don't need the 4000-char validation if it lets us simplify the
  implementation" ([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)). A design that
  removes the case is the opposite, and value 6 wants it.

## How they decide

Questions first, verdicts second. Most findings arrive as genuine questions — "Is this really
necessary?", "Are we sure this is the right approach? … give me your recommendation"
([SahajCloud#675](https://github.com/sydevs/SahajCloud/pull/675)) — and a well-argued answer wins:
"Go ahead with your recommendation", "Okay, we can leave it as is for now"
([SahajCloud#653](https://github.com/sydevs/SahajCloud/pull/653)). Push-back is explicitly
invited ("Push back if needed" — [SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181)).
But when the architecture itself is wrong, the verdict is total and unhedged: "This solution was
far too complicated" ([SahajCloud#354](https://github.com/sydevs/SahajCloud/issues/354)),
"This is not the right solution, closing"
([SahajAtlasWeb#172](https://github.com/sydevs/SahajAtlasWeb/pull/172)). **The review should
therefore ask sharp, answerable questions for judgement calls, and reserve flat assertions for
shape-level problems.**

## Repo-specific sensitivities

- **SahajCloud** — Payload-native mechanisms above all: `jsonSchema`, field validators, the right
  admin-component override point, `payload-types.ts` imports, `populate`/`defaultPopulate`
  discipline ([SahajCloud#535](https://github.com/sydevs/SahajCloud/pull/535)).
- **SahajAtlasWeb** — design-system stories stay non-technical; the embed/URL contract is
  host-hostile territory and must be robust; UI copy is reviewed word by word
  ([SahajAtlasWeb#181](https://github.com/sydevs/SahajAtlasWeb/pull/181),
  [#184](https://github.com/sydevs/SahajAtlasWeb/pull/184)).
- **WeMeditateWeb** — reach for Vike/ecosystem solutions before custom code
  ([WeMeditateWeb#72](https://github.com/sydevs/WeMeditateWeb/pull/72)).
- **SahajAtlasWordpress** — essentially no review history; no learned sensitivities yet.
- **claude-workflow** — merged without formal reviews; reviewer judgement arrives in PR comments
  and merge decisions instead.

## Recent refinements

<!-- Appended by nightly-improve-loop, newest first, one dated bullet per refinement, each citing
     the PRs behind it. When several bullets turn out to be one value, fold them into the
     section above where that value belongs and delete the bullets. -->

- **2026-11-29 — a rule the code enforces must be legible to the person it constrains.** Value 5
  reviews a user-facing change as product, and "what they flag most often" covers copy quality.
  Neither covers a refusal the editor only meets by tripping over it. Two PRs in one week, this
  review clean on both. On [SahajCloud#1254](https://github.com/sydevs/SahajCloud/pull/1254) three
  new `filterOptions` each drew *"This requirement need to be listed in the field description"* —
  on a line this review had already commented on, about what the validation costs, never about
  whether anyone is told. [SahajCloud#1243](https://github.com/sydevs/SahajCloud/pull/1243) is the
  same value from the other end: replace two virtual columns with a notice that signals where the
  page is available, then structure it like the Install tab's status.
  **Where a diff adds a validator, a `filterOptions` or any other refusal, the field's own
  description owes the rule, in the editor's words.** Where a constraint belongs to no single
  field, the surface owes a notice saying where the document stands, built from whatever pattern
  the admin panel already uses for status. An error message is not the answer: by then the editor
  has already made the choice.

- **2026-11-15 — the question is asked of the file as it stands, not only of what the diff adds.**
  Value 1's three readings all count what a diff introduces. Three PRs in one week asked instead
  for a pass over the whole file, including code the diff never touched, and this review raised
  none of them. [SahajCloud#1123](https://github.com/sydevs/SahajCloud/pull/1123): *"We've added
  quite a bit of code here. Look at this file as a whole and find opportunities to streamline and
  simplify this code. Remove unnecessary indirection"* — the review had posted three findings,
  each on a piece. [SahajCloud#1149](https://github.com/sydevs/SahajCloud/pull/1149): *"Review
  this file and ensure it is as resilient as possible against future PayloadCMS updates."*
  [SahajCloud#1147](https://github.com/sydevs/SahajCloud/pull/1147): *"Review this entire file,
  can we reduce the custom CSS at all by relying on Payload built-ins or our other custom
  components?"*, and beside it *"Would it make sense to generalize these styles so they could be
  used on any table across from the CMS? I think we already have tables that could make use of
  them"* — where the review had raised one finding, a correctness one.
  **A diff that adds to a file makes that file the reviewer's unit.** Gather step 4 already reads
  the touched files whole. Where the diff grows one materially, ask value 1's questions of the
  parts it did not add: the pieces already there, the siblings outside the file that could use
  what it holds, and what in it is custom where the platform now has an answer. Name what held as
  well as what should go — a pass that reports nothing is the answer they are owed, and the one
  the reviewer cannot get by reading the diff themselves.
