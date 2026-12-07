import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'
import type { CommandRunInput } from 'claude-code'

const CACHE = '/home/u/.cache/topo-sidebar'
const TOPO = JSON.stringify({ ticket: { label: '#59909 Dispatcher', href: 'https://x/59909' }, phases: [] })

const PANE = {
  plugin: 'topo-sidebar',
  component: 'Pane',
  requestId: 'topo',
  surface: 'terminal',
  props: { title: 'Topo', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

// Un disque en mémoire et un id de session modifiable, à la place de l'engine.
function fakeEngine(on: Parameters<TestBody>[1], files: Map<string, string>, session: { id: string }) {
  on('process.run', () => ({ value: { stdout: '/home/u\n', stderr: '', exitCode: 0 } }) as never)
  on('session.id', () => ({ value: session.id }))
  on('fs.read', (_, e) => {
    const text = files.get(e.path)
    if (text === undefined) throw new Error(`ENOENT ${e.path}`)
    return { value: text }
  })
  on('fs.write', (_, e) => (files.set(e.path, e.text), { value: undefined }))
  on('fs.exists', (_, e) => ({ value: files.has(e.path) }))
  on('fs.list', () => ({ value: [{ name: '59909.json', kind: 'file', size: 1, mtimeMs: 0, isLink: false }] }))
  on('command.register', () => ({ value: { command: 'topo' } }))
  on('ui.open', () => ({ value: { isPlaced: true } }))
  on('clock.every', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
}

test('/topo 59909 choisit le topo de la session', async ($, on) => {
  const files = new Map([[`${CACHE}/topos/59909.json`, TOPO]])
  const session = { id: 'A' }
  fakeEngine(on, files, session)
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })

  const answer = await $.command.run({ command: 'topo', args: '59909' } as CommandRunInput)

  expect(files.get(`${CACHE}/sessions/A`)).toBe('59909')
  expect(answer.text).toMatch(/59909 \(cette session\) \| #59909 Dispatcher/)
  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /#59909 Dispatcher/ }))?.text).toBe('#59909 Dispatcher')
  await ui.unmount()
})

test('sans pointeur, la sidebar dit comment choisir un topo', async ($, on) => {
  fakeEngine(on, new Map(), { id: 'A' })
  await $.session.start({ cwd: '/w', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ type: 'Text', text: /Pas de topo pour cette session/ }))).toBeTruthy()
  await ui.unmount()
})
