/**
 * The board's Status, derived. One pure function of a snapshot, run by
 * `apply` after a plan's writes, so the board shows where the item stands
 * now. Nothing reads Status back to decide: a drag on the board is reverted
 * on the item's next pass. (why: docs/why.md#status-is-derived-never-read)
 *
 *   awaiting — a person must act; the newest bot comment says what
 *   blocked  — not approved, and waits on an open native relationship
 *   hold     — not approved, and waits on a Hold Until date
 *   pending  — the machinery owes the next move
 *   working  — a session holds this item's lock, and nothing else
 *   done     — closed, or an issue whose PR is open
 *
 * `due` marks a Pending wait the machinery owns, which the reconciler checks
 * after `dispatch.pendingDueMinutes`. A wait on another open item has none.
 * (why: docs/why.md#pending-has-a-due-awaiting-has-a-reason)
 */

import { isBot, fullTreatment, isRoadmap, stackedPr, threadsWaiting, nowOf, refText } from './predicates.mjs'
import { botTranslationOnly, contractSyncPlan, docsPlan, loopMayNotMerge, proxyApproves, proxyVerdict, translationPlan } from './approvals.mjs'
import { needsAddressReview } from './decide.mjs'

const out = (key, reason, due = false) => ({ key, reason, due })
const refs = (list) => list.map((b) => `${b.owner && b.repo ? `${b.owner}/${b.repo}` : ''}#${b.number}`).join(', ')

/** A Hold Until date still ahead. */
export const held = (s) => Boolean(s.park?.until && !s.park.passed)

/** A child's Hold Until date, ahead of `now`. */
function childHeld(c, now) {
  return Boolean(c.holdUntil && c.holdUntil > now.toISOString().slice(0, 10))
}

export function deriveStatus(s, config, now = nowOf(s)) {
  const lock = config.labels.lock
  const locked = (s.item?.labels || []).includes(lock)
  const rec = s.record || {}
  if (s.kind === 'pr') return prStatus(s, config, locked, rec)
  if (s.item?.state !== 'open') return out('done', 'closed')
  if (locked) return out('working', rec.current?.handler ? `${rec.current.handler} is running` : 'a session holds it')
  if (s.openPrsClosingIt?.length) return out('done', `${s.openPrsClosingIt.map((r) => refText(r, s.repo)).join(', ')} is open for it`)
  if (rec.pending) return out('pending', `${rec.pending.handler}: ${rec.pending.reason}`, true)
  if (rec.recheck) return out('pending', 'an event arrived while it was locked', true)
  if (isRoadmap(s, config)) return goalStatus(s, config, rec, now)
  const approved = Boolean(rec.approved)
  // A blocker or a hold comes first, hand-back or not: nothing you do moves
  // the item until it clears. (why: docs/why.md#pending-has-a-due-awaiting-has-a-reason)
  if (s.blockedByOpen?.length) return approved ? out('pending', `approved — starts when ${refs(s.blockedByOpen)} close`) : out('blocked', `waits on ${refs(s.blockedByOpen)}`)
  if (held(s)) return out('hold', `until ${s.park.until}`)
  if (rec.handback) return out('awaiting', rec.handback.reason)
  if (s.openQuestions?.open) return out('awaiting', `${s.openQuestions.open} open question(s)`)
  if (approved) return s.parent?.setBuild ? out('pending', 'built in its goal\'s set') : out('pending', 'approved — implement is owed', true)
  return out('awaiting', 'needs a verdict')
}

/**
 * A goal is the human's while it needs a verdict of its own. Once approved,
 * it follows its children: Blocked only if every open one is, Hold only if
 * every open one is, otherwise in delivery.
 */
function goalStatus(s, config, rec, now) {
  // A plan only runs on an `implement`, so a goal planned before approval
  // lived in the record was approved all the same.
  const approved = Boolean(rec.approved) || (rec.dispatches || []).some((d) => d.handler === 'implement-roadmap')
  if (s.blockedByOpen?.length) return approved ? out('pending', `approved — plans when ${refs(s.blockedByOpen)} close`) : out('blocked', `waits on ${refs(s.blockedByOpen)}`)
  if (held(s)) return out('hold', `until ${s.park.until}`)
  if (rec.handback) return out('awaiting', rec.handback.reason)
  if (s.openQuestions?.open) return out('awaiting', `${s.openQuestions.open} open question(s)`)
  if (rec.verifyDue) return out('pending', 'the completion check is owed', true)
  const kids = s.children || []
  if (!approved) return out('awaiting', kids.length ? 'approve the plan with implement' : 'plan it with implement')
  if (!kids.length) return out('pending', 'the plan is owed', true)
  const open = kids.filter((c) => c.state === 'open')
  if (!open.length) return out('awaiting', 'every child closed, and the goal is still open')
  // A plan whose tickets nobody approved is still a plan awaiting its verdict.
  if (open.every((c) => c.proposal && !c.prs && !c.locked)) return out('awaiting', 'approve the plan\'s tickets with implement')
  const kind = (c) => (c.locked ? 'working' : c.prs ? 'done' : c.blockedByOpen?.length ? 'blocked' : childHeld(c, now) ? 'hold' : 'open')
  const kinds = open.map(kind)
  if (kinds.every((k) => k === 'blocked')) return out('blocked', 'every open child waits on a blocker')
  if (kinds.every((k) => k === 'hold')) return out('hold', 'every open child is held')
  const tally = Object.entries(kinds.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {})).map(([k, n]) => `${n} ${k}`).join(', ')
  return out('pending', `in delivery — children: ${tally}`)
}

function prStatus(s, config, locked, rec) {
  const pr = s.pr
  if (!pr || pr.state !== 'open') return out('done', pr?.merged ? 'merged' : 'closed')
  if (locked) return out('working', rec.current?.handler ? `${rec.current.handler} is running` : 'a session holds it')
  if (s.linkedLocked?.length) return out('pending', `the session on ${refText(s.linkedLocked[0], s.repo)} owns this branch`)
  const author = pr.user?.login
  if (!fullTreatment(author, config)) return out('awaiting', 'outside PR — the bot answers a mention only')
  if (stackedPr(s)) return out('awaiting', `stacked on ${pr.base.ref} — merge it there, or retarget it to ${pr.base.defaultBranch}`)
  if (rec.handback) return out('awaiting', rec.handback.reason)
  if (pr.draft) return isBot(author, config) ? out('pending', 'draft — the build or the critic owes the next move', true) : out('awaiting', 'your draft — mark it ready, or mention the bot')
  if (rec.pending) return out('pending', `${rec.pending.handler}: ${rec.pending.reason}`, true)
  if (needsAddressReview(s, config)) return out('pending', 'a reply is owed', true)
  const waiting = threadsWaiting(s, config)
  if (waiting.length) return out('awaiting', `${waiting.length} thread(s) wait on your reply or resolution`)
  if (s.normalized?.reviewDecision !== 'APPROVED' && !checkCounted(pr)) {
    if (s.mergeable === 'CONFLICTING') return out('pending', 'conflicts with its base', true)
    if (s.ci?.failing?.length) return out('pending', 'CI is red', true)
    if (proxyApproves(author, config)) return ownerUnapproved(s, config)
    const check = carriedBy(s, config)
    if (check) return out('pending', `the ${check} check's approval is owed`, true)
    return out('awaiting', 'review')
  }
  if (loopMayNotMerge(s, config)) return out('awaiting', 'approved — merging it is yours')
  if (s.mergeable === 'CONFLICTING') return out('pending', 'approved — conflicts with its base', true)
  if (s.ci?.failing?.length) return out('pending', 'approved — CI is red', true)
  if (s.linkedBlockedOpen?.length) return out('pending', `approved — merges after ${s.linkedBlockedOpen.join(', ')}`)
  if (pr.autoMergeArmed) return out('pending', 'approved — the merge queue owes it', true)
  // (why: docs/why.md#the-owner-arms-their-own-pr)
  if (proxyApproves(author, config)) return out('awaiting', 'approved — enable auto-merge when you want it merged')
  return out('pending', 'approved — auto-merge is owed', true)
}

/**
 * An Actions check approved the head, and GitHub counts it. `reviewDecision`
 * in the snapshot is derived from the reviewer's approvals alone, so it never
 * sees `github-actions[bot]`'s; the check's own `decision` is GitHub's answer,
 * read once the check approved. (why: docs/why.md#a-check-approved-pr-reads-as-approved)
 */
function checkCounted(pr) {
  const counted = (approved, decision) => Boolean(approved) && decision === 'APPROVED'
  return counted(pr.contractSync?.approvedByCheck, pr.contractSync?.decision)
    || counted(pr.translationCheck?.approvedAtHead, pr.translationCheck?.decision)
    || counted(pr.docsCheck?.approvedAtHead, pr.docsCheck?.decision)
}

/**
 * The check that carries this PR, while its plan asks no reviewer: the
 * plan's own answer, so the board never promises an approval the next pass
 * refuses. (why: docs/why.md#a-check-approved-pr-reads-as-approved)
 */
function carriedBy(s, config) {
  const carries = (plan) => !plan.some((a) => a.type === 'requestReviewer')
  if (s.pr.contractSyncOnly) return carries(contractSyncPlan(s, config)) ? 'contract' : null
  if (botTranslationOnly(s, config)) return carries(translationPlan(s, config)) ? 'translation' : null
  if (s.pr.docsOnly) return carries(docsPlan(s)) ? 'docs' : null
  return null
}

/**
 * The owner's PR is approved by the bot, not reviewed by a person, so it is
 * the machinery's until the bot holds that approval for a commit of its own
 * the owner has not vouched for. (why: docs/why.md#the-owners-pr-is-approved-by-the-bot)
 */
function ownerUnapproved(s, config) {
  // `proxyVerdict` is the plan's own answer, so the board never promises an
  // approval the next pass refuses. Both of its refusals come before CI:
  // CI going green releases neither.
  const verdict = proxyVerdict(s, config)
  if (verdict === 'held') {
    return out('awaiting', `the newest commit, ${s.pr.head.sha.slice(0, 7)}, is the bot's — read it, then say \`${config.dispatch.commandPrefix} approve\` or enable auto-merge`)
  }
  if (verdict === 'unread') return out('awaiting', 'GitHub maps the newest commit to no account, so the bot will not approve it — approve it in a review')
  if (!s.ci?.green) return out('pending', 'CI is running — the bot approves once it is green', true)
  return out('pending', 'the bot\'s approval is owed', true)
}
