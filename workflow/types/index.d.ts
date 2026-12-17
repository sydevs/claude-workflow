export type Pull = {
  repository: string
  number: number
  url: string
  branch: string
  head: string
  preview: string
  says: string
}
/** A branch on this laptop. `local` and `storybook` are ports, 0 when nothing runs. */
export type Place = {
  repository: string
  branch: string
  head: string
  isOurs: boolean
  isHeld: boolean
  isDirty: boolean
  /** It holds a commit that is on no remote branch. */
  isAhead: boolean
  local: number
  storybook: number
}
/** One open pull request, or a branch with none (`number` 0). `preview`, `local` and `storybook` are addresses, '' when there is none. */
export type Line = {
  repo: string
  number: number
  branch: string
  says: string
  isYours: boolean
  isReady: boolean
  url: string
  preview: string
  local: string
  storybook: string
}
export type Action = { skill: string; label: string; isNext: boolean }
/** What a status row draws, each list in the order to show it. */
export type Status = { lines: Line[]; merged: { name: string; url: string }[]; actions: Action[] }
/** A command the row offers a new session. */
export type Command = { name: string; does: string }

declare module 'claude-code' {
  interface PluginState {
    workflow: { pulls: Shaped<Pull[]>; status: Shaped<Status>; starters: Command[] }
  }
}
