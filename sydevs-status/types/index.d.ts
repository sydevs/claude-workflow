/** The command a button started, until it answers. */
export type Pending = string | null

declare module 'claude-code' {
  interface PluginState {
    'sydevs-status': { isHelpOpen: boolean; pending: Pending }
  }
}
