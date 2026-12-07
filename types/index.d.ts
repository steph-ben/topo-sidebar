export type Opened = string[]

declare module 'claude-code' {
  interface PluginState {
    'topo-sidebar': { opened: Opened; source: string; current: string }
  }
}
