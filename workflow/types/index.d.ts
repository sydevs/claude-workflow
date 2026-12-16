export type Pull = {
  repository: string
  number: number
  url: string
  branch: string
  head: string
  preview: string
  says: string
  turn: 'you' | 'wait' | 'over'
}
/** A branch on this laptop. `local` and `storybook` are ports, 0 when nothing runs. */
export type Place = {
  repository: string
  branch: string
  head: string
  isOurs: boolean
  isHeld: boolean
  isDirty: boolean
  isUnpushed: boolean
  local: number
  storybook: number
}
export type Row = { pulls: Pull[]; places: Place[]; servers: number }
export type Command = { name: string; does: string }

declare module 'claude-code' {
  interface PluginState {
    workflow: { row: Shaped<Row>; commands: Command[] | null; pending: string | null }
  }
}
