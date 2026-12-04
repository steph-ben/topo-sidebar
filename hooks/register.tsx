import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Sidebar du topo d'un chantier, lu dans ~/.cache/topo-sidebar/<dossier de la session>.json.
// Le fichier vit hors du projet : ses mises à jour ne s'affichent pas comme des modifications du dépôt.
// Chaque phase et chaque tâche se déplie d'un clic, ou d'un chiffre (0-6) quand la sidebar a le focus.
const PANE = 'topo'
const REFRESH_MS = 2000

type Link = { label: string; href: string }
type Item = { id: string; state: string; label: string; details?: string[]; links?: Link[]; children?: Item[] }
type Ticket = { id: string; title: string; href: string; state?: string; children?: Ticket[] }
type Topo = {
  title?: string
  ticket?: Link
  phases: Item[]
  next?: { text: string; links?: Link[] }
  branches?: Item[]
  tickets?: Ticket[]
}

// Phases : pastilles 🟢 fait, 🔵 en cours, ⚪ à faire. Les MR et les tickets gardent l'emoji d'état de leur outil,
// écrit tel quel dans le JSON (MR 📝 brouillon, 🔀 ouverte, 🟣 fusionnée, ⛔ fermée ; tickets 🆕 🔄 👀 ✅).
// Bleu (thème) pour les liens ; la ligne en cours est en gras, les lignes faites ou retirées en grisé.
const ACCENT = 'suggestion'
const STATES: Record<string, { glyph: string; dim?: boolean }> = {
  '✅': { glyph: '🟢', dim: true },
  '🔶': { glyph: '🔵' },
  '⏳': { glyph: '⚪' },
  '⏸': { glyph: '⏸️', dim: true },
  '➖': { glyph: '⚫', dim: true },
  '🧪': { glyph: '🧪' },
}
const stateOf = (state?: string) => (state ? STATES[state] ?? { glyph: state } : undefined)

const opened = atom({ plugin: 'topo-sidebar', key: 'opened' } as const, ['5'])
// Texte brut du fichier : le timer ne réécrit l'atome (et ne redessine) que s'il a changé.
const source = atom({ plugin: 'topo-sidebar', key: 'source' } as const, '')

// /home/a/projet -> ~/.cache/topo-sidebar/-home-a-projet.json
async function topoPath($: { session: { cwd(): Promise<string> }; process: { run(argv: readonly string[]): Promise<{ stdout: string }> } }) {
  const home = (await $.process.run(['printenv', 'HOME'])).stdout.trim()
  return `${home}/.cache/topo-sidebar/${(await $.session.cwd()).replaceAll('/', '-')}.json`
}

// Numéro de MR (!420) ou de ticket (#59909) en tête du libellé d'un lien.
const NUMBER = /([!#]\d+)/
const numberOf = (link: Link) => link.label.match(NUMBER)?.[1]
const hrefsByNumber = (list: Link[] | undefined) =>
  new Map((list ?? []).flatMap(link => (numberOf(link) ? [[numberOf(link)!, link.href] as const] : [])))

let topoFile = 'le fichier du topo'

function parse(text: string): Topo | string {
  if (!text) return `Pas de topo : écris ${topoFile}`
  try {
    const topo = JSON.parse(text) as Topo
    return Array.isArray(topo.phases) ? topo : `${topoFile} : clé "phases" absente`
  } catch (err) {
    return `${topoFile} illisible : ${String(err)}`
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'topo', description: 'Ouvre la sidebar du topo' })
    topoFile = await topoPath($)
    const path = topoFile
    const reload = async () => {
      const text = await $.fs.read(path).catch(() => '')
      if (text !== (await read($, source))) await update($, source, () => text)
    }
    await reload()
    $.clock.every(REFRESH_MS, reload)
    return next(e)
  })

  on('command.run', { command: 'topo' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Topo' })
    return { text: 'Sidebar topo ouverte.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const topo = parse(await read($, source))
    if (typeof topo === 'string') return <Text dimColor>{topo}</Text>

    const open = await read($, opened)
    const toggle = (id: string) =>
      update($, opened, list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))
    const links = (list: Link[] | undefined, indent: string) =>
      list?.map(link => <Text>{indent}<Link href={link.href}><Text color={ACCENT}>↗ {link.label}</Text></Link></Text>)

    // Une ligne de détail où chaque !MR ou #ticket qui a un lien devient cliquable.
    const detailLine = (line: string, hrefs: Map<string, string>, indent: string) => (
      <Text dimColor>
        {indent}
        {line.split(NUMBER).map(part => {
          const href = hrefs.get(part)
          return href ? <Link href={href}><Text color={ACCENT} dimColor={false}>{part}</Text></Link> : part
        })}
      </Text>
    )

    // Largeur utile de la sidebar, pour tirer les traits jusqu'au bord.
    const cols = Math.max(24, (e.props as { bodyColumns?: number }).bodyColumns ?? 40)
    const rule = (used: number) => '─'.repeat(Math.max(2, cols - used))

    // Titre de section : emoji, nom en capitales, trait gris jusqu'au bord.
    const sectionTitle = (emoji: string, label: string) => (
      <Box marginTop={1}>
        <Text bold>{emoji} {label.toUpperCase()} </Text>
        <Text color="subtle">{rule(label.length + 4)}</Text>
      </Box>
    )

    const stateGlyph = (state?: string) => {
      const st = stateOf(state)
      return st ? <Text>{st.glyph} </Text> : null
    }

    // Barre d'avancement des phases, comme la status line : ▰ fait, ▱ reste (les phases retirées ➖ ne comptent pas).
    const progress = () => {
      const counted = topo.phases.filter(p => p.state !== '➖')
      const done = counted.filter(p => p.state === '✅').length
      const width = Math.min(16, Math.max(6, cols - 20))
      const full = counted.length ? Math.round((done / counted.length) * width) : 0
      return (
        <Text>
          <Text color="success">{'▰'.repeat(full)}</Text>
          <Text dimColor>{'▱'.repeat(width - full)}</Text>
          <Text color="success"> {done}/{counted.length}</Text>
        </Text>
      )
    }

    // Arborescence des tickets : ├─ / └─ devant chaque enfant, │ pour prolonger le parent.
    const ticketRows = (list: Ticket[], prefix: string, isRoot: boolean): JSX.Element[] =>
      list.flatMap((t, i) => {
        const last = i === list.length - 1
        const branch = isRoot ? '' : last ? '└─ ' : '├─ '
        const childPrefix = isRoot ? '' : prefix + (last ? '   ' : '│  ')
        return [
          <Text key={t.id}>
            <Text dimColor>{prefix}{branch}</Text>
            {t.state ? `${t.state} ` : ''}<Link href={t.href}><Text color={ACCENT}>#{t.id}</Text></Link> {t.title}
          </Text>,
          ...ticketRows(t.children ?? [], childPrefix, false),
        ]
      })

    const row = (item: Item, depth: number): JSX.Element => {
      const isOpen = open.includes(item.id)
      const hrefs = hrefsByNumber(item.links)
      const inline = new Set(
        (item.links ?? []).filter(link => item.details?.some(line => line.split(NUMBER).includes(numberOf(link) ?? ''))),
      )
      const canOpen = Boolean(item.details?.length || item.links?.length || item.children?.length)
      const indent = '  '.repeat(depth)
      const arrow = canOpen ? (isOpen ? '▾' : '▸') : ' '
      const current = item.state === '🔶'
      const done = Boolean(stateOf(item.state)?.dim)
      const hotkey = depth === 0 && /^\d$/.test(item.id) ? item.id : undefined
      return (
        <Box flexDirection="column" key={item.id}>
          <Button key={item.id} hotkey={hotkey} plain onPress={() => toggle(item.id)}>
            <Text color="subtle">{indent}{arrow} </Text>{stateGlyph(item.state)}
            <Text bold={current} dimColor={done}>{item.label}</Text>
          </Button>
          {isOpen && item.details?.map(line => detailLine(line, hrefs, `${indent}    `))}
          {isOpen && links(item.links?.filter(link => !inline.has(link)), `${indent}    `)}
          {isOpen && item.children?.map(child => row(child, depth + 1))}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        {topo.ticket && (
          <Box flexDirection="column" marginBottom={1}>
            <Text>
              <Text bold>📋 </Text>
              <Link href={topo.ticket.href}><Text bold>{topo.ticket.label}</Text></Link>
            </Text>
            <Text>   {progress()}</Text>
          </Box>
        )}
        {topo.phases.map(phase => row(phase, 0))}
        {topo.next && (
          <Box flexDirection="column">
            {sectionTitle('🎯', 'Next')}
            <Text>{topo.next.text}</Text>
            {links(topo.next.links, '')}
          </Box>
        )}
        {topo.branches?.length ? (
          <Box flexDirection="column">
            {sectionTitle('🌿', 'Branches')}
            {topo.branches.map(item => row(item, 0))}
          </Box>
        ) : null}
        {topo.tickets?.length ? (
          <Box flexDirection="column">
            {sectionTitle('🎫', 'Tickets')}
            {ticketRows(topo.tickets, '', true)}
          </Box>
        ) : null}
      </Box>
    )
  })
}
