export type Pull = { repository: string; number: number; title: string; url: string; state: string }
export type Row = { pulls: Pull[]; left: string }

declare module 'claude-code' {
  interface PluginState {
    workflow: { row: Shaped<Row>; help: string | null }
  }
}
