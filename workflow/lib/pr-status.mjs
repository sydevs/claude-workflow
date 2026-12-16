/**
 * What the status row says: the one query that reads its pull requests, the
 * line each branch gets, and the buttons. No I/O, and no `node:` import: the
 * row's module runs outside Node.
 */

const FIELDS = `number url body headRefName headRefOid state isDraft reviewDecision mergeable isInMergeQueue
  autoMergeRequest { enabledAt }
  labels(first: 20) { nodes { name } }
  reviewThreads(last: 50) { nodes { isResolved comments(last: 1) { nodes { author { login } } } } }
  commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }`

// The loop works in the repos that carry this file, and in no other.
const REPO = 'nameWithOwner loop: object(expression: "HEAD:.claude/workflow.json") { id }'

/**
 * One GraphQL query for the newest PR of each branch, and for each PR already
 * known: a PR outlives its local branch, so the row keeps it after a cleanup.
 */
export function pullsQuery(branches, known) {
  const repo = (slug) => {
    const [owner, name] = slug.split('/')
    return `repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)})`
  }
  const parts = [
    ...branches.map(
      (b, i) =>
        `b${i}: ${repo(b.repository)} { ${REPO} pullRequests(headRefName: ${JSON.stringify(b.branch)}, first: 1, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ${FIELDS} } } }`,
    ),
    ...known.map((p, i) => `k${i}: ${repo(p.repository)} { ${REPO} pullRequest(number: ${Number(p.number)}) { ${FIELDS} } }`),
  ]
  return parts.length ? `{ ${parts.join('\n')} }` : null
}

/**
 * Every status, most urgent first: a person's turn, then the loop's or
 * GitHub's. A line is drawn in this order, so one that needs you is on top.
 */
const YOURS = ['ready to merge', 'needs approval', 'check comments', 'CI failed', 'has conflicts', 'draft', 'not pushed', 'paused']
const THEIRS = ['sydevs-bot working', 'sydevs-bot queued', 'CI running', 'merging', 'no PR']
const OVER = ['merged', 'closed']
const rank = [...YOURS, ...THEIRS, ...OVER]

/**
 * What a PR waits on, as one of the statuses above. First match wins. Without
 * the loop, what it would have mended is a person's.
 */
export function prState(pr, { hasLoop = true, bot = 'sydevs-bot', lock = 'bot:working', paused = 'paused' } = {}) {
  const loop = (without) => (hasLoop ? 'sydevs-bot queued' : without)
  const labelled = (name) => pr.labels?.nodes?.some((l) => l.name === name)
  if (pr.state !== 'OPEN') return pr.state.toLowerCase()
  if (pr.isInMergeQueue) return 'merging'
  if (labelled(lock)) return 'sydevs-bot working'
  if (labelled(paused)) return 'paused'
  if (pr.mergeable === 'CONFLICTING') return loop('has conflicts')
  const checks = pr.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state
  if (checks === 'FAILURE' || checks === 'ERROR') return loop('CI failed')
  if (checks === 'PENDING' || checks === 'EXPECTED') return 'CI running'
  if (pr.isDraft) return loop('draft')
  const open = pr.reviewThreads?.nodes?.filter((t) => !t.isResolved) ?? []
  const isAnswered = open.every((t) => t.comments.nodes[0]?.author?.login === bot)
  if (!isAnswered || pr.reviewDecision === 'CHANGES_REQUESTED') return loop('check comments')
  if (open.length) return 'check comments'
  if (pr.reviewDecision === 'APPROVED') return pr.autoMergeRequest ? 'merging' : 'ready to merge'
  return 'needs approval'
}

/** The first preview link in a PR body, or ''. `finalize-pr` writes the section. */
const previewIn = (body) =>
  (body?.split(/^## Preview[ \t]*$/m)[1]?.split(/^## /m)[0].match(/https:\/\/[^\s)>\]]+/g) ?? []).find((u) => !u.startsWith('https://github.com/')) ?? ''

/** The answer as a list, each PR once. */
export function readPulls(data) {
  const byUrl = new Map()
  for (const repo of Object.values(data ?? {})) {
    for (const pr of repo?.pullRequest ? [repo.pullRequest] : (repo?.pullRequests?.nodes ?? [])) {
      const { number, url, body, headRefName: branch, headRefOid: head } = pr
      byUrl.set(url, { repository: repo.nameWithOwner, number, url, branch, head, preview: previewIn(body), says: prState(pr, { hasLoop: Boolean(repo.loop) }) })
    }
  }
  return byTurn([...byUrl.values()])
}

export const byTurn = (items) => [...items].sort((a, b) => rank.indexOf(a.says) - rank.indexOf(b.says))

export const isOver = (pr) => OVER.includes(pr.says)

const repoName = (slug) => slug.split('/').at(-1)
const localhost = (port) => (port ? `http://localhost:${port}` : '')

/**
 * Whether a branch holds work GitHub has not got. A PR that holds its commits
 * has them, though the remote branch is gone: GitHub deletes that after a
 * squash merge, and keeps the PR's head.
 */
const isAhead = (place, pulls) =>
  place.isUnpushed && (place.isDirty || !pulls.some((p) => p.repository === place.repository && p.head === place.head))

/**
 * What the status row draws. One line per open PR, and one per branch that
 * has none but holds work or runs a server. Work not pushed outranks what the
 * PR waits on, because a push starts that over.
 */
export function statusOf({ pulls, places: found, servers }) {
  const places = found.map((b) => ({ ...b, isUnpushed: isAhead(b, pulls) }))
  const going = pulls.filter((p) => !isOver(p))
  const isSame = (a, b) => a.repository === b.repository && a.branch === b.branch
  const line = (place, pull) => ({
    repo: repoName((pull ?? place).repository),
    number: pull?.number ?? 0,
    branch: (pull ?? place).branch.split('/').at(-1),
    says: place?.isUnpushed ? 'not pushed' : (pull?.says ?? 'no PR'),
    url: pull?.url ?? '',
    preview: pull?.preview ?? '',
    local: localhost(place?.local),
    storybook: localhost(place?.storybook),
  })
  const lines = byTurn([
    ...going.map((p) => line(places.find((b) => isSame(b, p)), p)),
    ...places.filter((b) => (b.isUnpushed || b.local || b.storybook) && !going.some((p) => isSame(b, p))).map((b) => line(b)),
  ]).map((l) => ({ ...l, isYours: YOURS.includes(l.says) }))

  const ready = lines.filter((l) => l.says === 'ready to merge').length
  const unpushed = places.filter((b) => b.isUnpushed).length
  // What Clean up would take now: it keeps a worktree or branch with work in it.
  const left = servers + places.filter((b) => b.isOurs && !b.isHeld && !b.isUnpushed).length
  const actions = [
    { skill: 'land-prs', label: 'Merge', count: ready, isNext: true },
    { skill: 'finalize-pr', label: 'Push for review', count: unpushed, isNext: !ready },
    { skill: 'cleanup', label: 'Clean up', count: left, isNext: pulls.length > 0 && !lines.some((l) => l.says !== 'no PR') },
  ]
  return {
    lines,
    merged: pulls.filter((p) => p.says === 'merged').map((p) => ({ name: `${repoName(p.repository)}#${p.number}`, url: p.url })),
    actions: actions.filter((a) => a.count).map(({ skill, label, count, isNext }) => ({ skill, label: `${label} (${count})`, isNext })),
  }
}
