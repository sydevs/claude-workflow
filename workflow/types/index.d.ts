export type Pull = {
  repository: string
  number: number
  title: string
  url: string
  preview: string
  says: string
  turn: 'you' | 'wait' | 'over'
}
/** `ports` and `worktrees` are this session's; `unpushed` names the repos whose work is only here. */
export type Row = { pulls: Pull[]; ports: number[]; unpushed: string[]; worktrees: number }
export type Command = { name: string; does: string }

declare module 'claude-code' {
  interface PluginState {
    workflow: { row: Shaped<Row>; commands: Command[] | null; pending: string | null }
  }
}
