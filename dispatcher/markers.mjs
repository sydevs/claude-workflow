/**
 * The body lines the loop writes and Actions reads.
 *
 * A cloud session cannot write a native issue relationship, so the audits
 * and `implement-roadmap` write `Blocked by: <url>` into `## Notes`, and the
 * dispatcher turns the line into a relationship, then deletes it.
 * `Re-check: <date>` parks a ticket until a date. `Sentry: <url> (id: <n>)`
 * names the Sentry issue a merge resolves. All three formats come from
 * `shared-format-ticket/SKILL.md`. A ticket's `## Open questions` and a session's
 * `sydevs-request` marker are read here too.
 */

/**
 * The mark `apply`'s `commentOnce` opens a once-per-key comment with. It lives
 * here because `decide` reads one back: a vouch counts only after the bot has
 * asked about that head. (why: docs/why.md#the-owners-pr-is-approved-by-the-bot)
 */
export const DISPATCHER_MARK = '<!-- sydevs-dispatcher: '
/** The opening mark of the once-per-key comment for `key`. */
export function dispatcherMark(key) {
  return `${DISPATCHER_MARK}${String(key || '').replace(/-->/g, '--&gt;')} -->`
}

/** Struck through, once the bullet is gone: `~~x~~`, or `**~~x~~**`. */
const STRUCK = /^[*_`]*~~/

function lines(body) {
  return String(body || '').split(/\r?\n/).map((l) => l.trim())
}

/** A triple-backtick fence line, indented or not. */
const isFence = (line) => line.trim().startsWith('```')

/**
 * The body's lines, trimmed, with every fenced block dropped. A marker inside
 * a fence is documentation: `shared-format-ticket/SKILL.md` shows three of these
 * formats that way, and its own examples would otherwise be read as state.
 * (why: docs/why.md#the-marker-reader-matches-words-not-punctuation)
 */
function* liveLines(body) {
  let fenced = false
  for (const l of lines(body)) {
    if (isFence(l)) { fenced = !fenced; continue }
    if (!fenced) yield l
  }
}

/** A list bullet, then leading markdown emphasis — what a human writes and a parser should not see. */
const BULLET = /^[-*+]\s+/
const EMPHASIS = /^[*_~`]*/

/**
 * The text after the marker words on a live `Blocked by` line, or null. The
 * bullet comes off before the strike test, or `- ~~Blocked by …~~` reads live.
 */
function blockerText(line, words) {
  const item = line.trim().replace(BULLET, '')
  if (STRUCK.test(item)) return null
  const bare = item.replace(EMPHASIS, '')
  return bare.toLowerCase().startsWith(words) ? bare : null
}

const markerWords = (marker) => String(marker).replace(/:\s*$/, '').toLowerCase()

/**
 * In-org issues named by live `Blocked by` lines. A struck-through line
 * (`~~Blocked by: …~~`, bulleted or not) is skipped.
 *
 * The line is write-only. A session cannot write a native relationship, so it
 * writes the line; the dispatcher creates the relationship, then deletes the
 * line with `stripBlockedBy`. The relationship is the state from then on.
 * (why: docs/why.md#a-converted-blocker-line-is-deleted)
 *
 * **The reader matches the words, not the punctuation.** The loop writes
 * `Blocked by: <url>` exactly, but people write `**Blocked by sydevs/X#9.**`,
 * and a reader that misses that concludes there is no blocker. A false
 * positive skips a ticket and says why. A false negative writes code against
 * a contract that does not exist.
 * (why: docs/why.md#the-marker-reader-matches-words-not-punctuation)
 *
 * Both spellings of a target are accepted: a full in-org issue URL, and
 * `owner/repo#N`. A bare `#N` is not — it would resolve against whichever
 * repository rendered it. PR URLs are ignored.
 *
 * A fenced line is documentation, not a blocker — `liveLines` drops it.
 */
export function parseBlockedBy(body, org, marker = 'Blocked by') {
  const by = new Map()
  for (const { bare } of blockerLines(body, marker)) {
    for (const r of parseRefs(bare, org)) by.set(`${r.repo}#${r.number}`, r)
  }
  return [...by.values()]
}

/**
 * Every live `Blocked by` line, as `{ line, bare }` — the line as written,
 * trimmed, and the text the matcher reads. One scan, two readers: a line's
 * recognition is asserted here and nowhere else.
 */
function blockerLines(body, marker) {
  const words = markerWords(marker)
  const out = []
  for (const l of liveLines(body)) {
    const bare = blockerText(l, words)
    if (bare !== null) out.push({ line: l.replace(BULLET, ''), bare })
  }
  return out
}

/**
 * A target a `Blocked by` line could be naming: an issue or pull-request URL
 * in any org, `owner/repo#N`, or a bare `#N`. Reporting is narrower than
 * reading on purpose. The reader matches the words loosely, because people
 * write `**Blocked by sydevs/X#9.**`, and `docs/why.md#the-marker-reader-matches-words-not-punctuation`
 * priced that looseness as a run skipping a ticket. A comment on a live
 * ticket is dearer, so only a line that reaches for a target and misses is
 * reported — `Blocked by the lack of staging credentials.` is prose.
 */
const TARGET = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/(?:issues|pull)\/\d+|\b[\w.-]+\/[\w.-]+#\d+|(?<![\w\/])#\d+\b/g

/**
 * `{ line, targets }` per live `Blocked by` line that reaches for a target and
 * resolves no in-org issue — a PR URL, a bare `#N`, another org's issue.
 * `parseBlockedBy` drops such a line silently, so no caller can tell "no
 * blocker line" from "a blocker line naming nothing", and the body keeps
 * advertising a blocker nothing enforces.
 * (why: docs/why.md#an-unresolved-blocker-line-is-reported)
 *
 * `targets` is what a caller keys a report on: short, and stable while the
 * author rewords the reason after the em dash. It is reported in the order
 * written, so a key built from it sorts first — an author correcting one of
 * two targets often rewrites the pair, and the order must not re-post the
 * advice. A line that resolved at least one target is not reported at all —
 * the ticket is related and carries `blocked`, so nothing diverges.
 */
export function unresolvedBlockers(body, org, marker = 'Blocked by') {
  const out = []
  const seen = new Set()
  for (const { line, bare } of blockerLines(body, marker)) {
    if (parseRefs(bare, org).length) continue
    const targets = [...new Set(bare.match(TARGET) || [])]
    const key = [...targets].sort().join(' ')
    if (!targets.length || seen.has(key)) continue
    seen.add(key)
    out.push({ line, targets })
  }
  return out
}

/** In-org issues named in `text`, as full issue URLs or `owner/repo#N`. A bare `#N` names no repository. */
export function parseRefs(text, org) {
  const out = []
  const seen = new Set()
  const urlRe = new RegExp(`https://github\\.com/${org}/([A-Za-z0-9_.-]+)/issues/(\\d+)`, 'g')
  const shortRe = new RegExp(`\\b${org}/([A-Za-z0-9_.-]+)#(\\d+)\\b`, 'g')
  for (const re of [urlRe, shortRe]) {
    for (const m of String(text || '').matchAll(re)) {
      const key = `${m[1]}#${m[2]}`
      if (seen.has(key)) continue
      seen.add(key)
      out.push({ owner: org, repo: m[1], number: Number(m[2]) })
    }
  }
  return out
}

/**
 * `{ body, dropped }`: `body` without each `Blocked by` line `parseBlockedBy`
 * reads whose in-org targets are all in `related` (`{ repo, number }`). A line
 * naming no in-org target, or any target still unrelated, stays. The rest
 * survives byte for byte, line endings included: the blank run a dropped line
 * leaves collapses to one, and a heading the drop empties stays.
 *
 * A fenced line is kept here, not skipped: this loop must emit every unit it
 * does not drop, so it tracks the fence itself and shares only `isFence`. A
 * reader-only fix would relate nothing and still delete the documentation.
 * (why: docs/why.md#a-converted-blocker-line-is-deleted)
 */
export function stripBlockedBy(body, org, marker = 'Blocked by', related = []) {
  const raw = String(body || '')
  const words = markerWords(marker)
  const done = new Set(related.map((r) => `${r.repo}#${r.number}`))
  const blank = (u) => u.trim() === ''
  const kept = []
  const dropped = []
  let afterDrop = false
  let fenced = false
  // Split after each newline, so each line keeps its own `\n` or `\r\n`.
  for (const unit of raw.split(/(?<=\n)/)) {
    const fence = isFence(unit)
    if (fence) fenced = !fenced
    const bare = fence || fenced ? null : blockerText(unit, words)
    const refs = bare === null ? [] : parseRefs(bare, org)
    if (refs.length && refs.every((r) => done.has(`${r.repo}#${r.number}`))) {
      dropped.push(unit.replace(/\r?\n$/, ''))
      afterDrop = true
      continue
    }
    if (afterDrop && blank(unit) && (!kept.length || blank(kept[kept.length - 1]))) continue
    if (!blank(unit)) afterDrop = false
    kept.push(unit)
  }
  if (!dropped.length) return { body: raw, dropped }
  // A dropped last line had no newline of its own; the one before it goes too.
  if (afterDrop && !raw.endsWith('\n') && kept.length) kept.push(kept.pop().replace(/\r?\n$/, ''))
  return { body: kept.join(''), dropped }
}

/**
 * The `Re-check: YYYY-MM-DD` date, or null. The first live line wins. A list
 * item never reaches it, struck or not: the bullet fails `startsWith`.
 */
export function parseRecheck(body, marker = 'Re-check:') {
  for (const l of liveLines(body)) {
    if (STRUCK.test(l) || !l.toLowerCase().startsWith(marker.toLowerCase())) continue
    const m = /(\d{4}-\d{2}-\d{2})/.exec(l)
    if (m) return m[1]
  }
  return null
}

/** `{ url, id }` from a `Sentry: <url> (id: <n>)` line, or null. */
export function parseSentry(body) {
  for (const l of liveLines(body)) {
    const m = /^Sentry:\s*(\S+)\s+\(id:\s*(\d+)\)/i.exec(l)
    if (m) return { url: m[1], id: m[2] }
  }
  return null
}

/**
 * `{ total, open }` from a ticket body's `## Open questions` checklist, or
 * `{ total: 0, open: 0 }` when it has none. Only `- [ ]` and `- [x]` lines
 * count, up to the next heading; an option bullet under a question is not a
 * checkbox. An unticked item is a decision still owed, and `implement` waits
 * for it. (why: docs/why.md#a-decision-is-settled-before-the-build)
 */
export function parseOpenQuestions(body) {
  let inside = false
  let total = 0
  let open = 0
  for (const l of liveLines(body)) {
    if (/^#{1,6}\s/.test(l)) {
      if (inside) break
      inside = /^##\s+open questions\s*$/i.test(l)
      continue
    }
    if (!inside) continue
    const m = /^[-*+]\s+\[([ xX])\]/.exec(l)
    if (!m) continue
    total += 1
    if (m[1] === ' ') open += 1
  }
  return { total, open }
}

const REQUEST = /<!--\s*sydevs-request\s+(\{[\s\S]*?\})\s*-->/

/**
 * What a session asks the dispatcher to do after it ends, from the
 * `<!-- sydevs-request {...} -->` marker in its own comment. A session can
 * write a comment but not a label, a transfer or a dispatch, so this is how
 * it hands those over. Unknown keys are dropped. (why: docs/why.md#a-session-asks-actions-acts)
 *
 * - `replan: true` — a roadmap ticket's goal changed; re-plan its children
 * - `escalated: true` — a decision went up to this ticket's roadmap parent
 * - `transfer: { repo, milestone }` — move a roadmap ticket to its milestone's repo
 * - `relay: { branch, head, sha }` — move a PR's branch to the commit a session left on a relay branch
 */
export function parseRequest(body, repos = []) {
  const m = REQUEST.exec(String(body || ''))
  if (!m) return null
  let j
  try { j = JSON.parse(m[1]) } catch { return null }
  const out = {}
  if (j.replan === true) out.replan = true
  if (j.escalated === true) out.escalated = true
  if (j.continue === true) out.continue = true
  if (j.transfer && typeof j.transfer.repo === 'string' && repos.includes(j.transfer.repo)) {
    out.transfer = { repo: j.transfer.repo, milestone: typeof j.transfer.milestone === 'string' ? j.transfer.milestone : null }
  }
  // A relay names two branches and the commit to land. Each is shape-checked
  // here; whether this PR may take it is decide's call. (why: docs/why.md#the-relay)
  const r = j.relay
  if (r && typeof r.branch === 'string' && /^[\w.\/-]{1,200}$/.test(r.branch)
    && typeof r.head === 'string' && /^[^\s~^:?*[\\]{1,255}$/.test(r.head)
    && typeof r.sha === 'string' && /^[0-9a-f]{40}$/.test(r.sha)) {
    out.relay = { branch: r.branch, head: r.head, sha: r.sha }
  }
  return Object.keys(out).length ? out : null
}

/** True when the date has passed, compared as ISO date strings in UTC. */
export function datePassed(isoDate, now = new Date()) {
  if (!isoDate) return false
  return isoDate < now.toISOString().slice(0, 10)
}
