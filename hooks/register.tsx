import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Sidebar du topo d'un chantier, lu dans ~/.cache/topo-sidebar/<dossier de la session>.json.
// Le fichier vit hors du projet : ses mises à jour ne s'affichent pas comme des modifications du dépôt.
// Chaque phase et chaque tâche se déplie d'un clic.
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

// Style « timeline + pilules » : phases en frise verticale, sections en pilules sur fond coloré,
// une palette truecolor courte (Charm). Le JSON garde ses emojis ; le mod les traduit en glyphes fins.
const PALETTE = { violet: '#7D56F4', pink: '#F25D94', mint: '#04B575', cyan: '#00B4D8', amber: '#E8A33D', grey: '#6C6C6C' }

// Nœud de la frise et des sous-tâches, selon l'état du JSON.
const NODES: Record<string, { glyph: string; color: string; dim?: boolean }> = {
  '✅': { glyph: '●', color: PALETTE.mint, dim: true },
  '🔶': { glyph: '◉', color: PALETTE.violet },
  '⏳': { glyph: '○', color: PALETTE.grey },
  '⏸': { glyph: '◌', color: PALETTE.grey, dim: true },
  '➖': { glyph: '⊘', color: PALETTE.grey, dim: true },
  '🧪': { glyph: '◇', color: PALETTE.cyan },
}
const nodeOf = (state?: string) => NODES[state ?? ''] ?? { glyph: '○', color: PALETTE.grey }

// Emojis d'état des MR (GitLab) et des tickets (Redmine) écrits dans le texte : traduits en glyphes colorés.
// Un seul code couleur partout : menthe terminé, violet en cours, gris à faire, ambre attend quelqu'un, rose bloqué.
const INLINE: Record<string, { glyph: string; color: string }> = {
  '🔀': { glyph: '◆', color: PALETTE.violet }, // MR ouverte = en cours
  '📝': { glyph: '◇', color: PALETTE.grey },   // MR brouillon
  '🟣': { glyph: '◈', color: PALETTE.mint },   // MR fusionnée = terminée
  '⛔': { glyph: '✕', color: PALETTE.pink },   // MR fermée
  '🆕': { glyph: '○', color: PALETTE.grey },   // ticket New = à faire
  '🔄': { glyph: '◑', color: PALETTE.violet }, // ticket en cours
  '👀': { glyph: '◕', color: PALETTE.amber },  // ticket à vérifier = attend le PO
  '✅': { glyph: '●', color: PALETTE.mint },   // ticket résolu
}
const INLINE_RE = new RegExp(`(${Object.keys(INLINE).join('|')})`, 'u')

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

// Consigne ajoutée au prompt système de chaque session : où écrire le topo et dans quel format.
// C'est la seule source du format : toutes les sessions qui mettent le topo à jour la lisent.
const formatRules = (path: string) => `# Sidebar /topo (mod topo-sidebar)
Le topo de ce dossier est lu dans ${path}, relu toutes les 2 s. Quand tu fais ou mets à jour un topo, écris ce fichier (jq ou python dans une commande Bash), sans le montrer ni le citer dans tes comptes rendus. Respecte ce format, sinon l'affichage casse :
- Racine : { ticket: {label, href}, phases: [Item], next: {text, links?}, branches: [Item], tickets: [Ticket] }.
- Item = { id, state, label, details?: [texte], links?: [{label, href}], children?: [Item] }. state : ✅ fait, 🔶 en cours, ⏳ à faire, ⏸ de côté, ➖ retiré. Jamais d'emoji dans un label.
- branches : un Item par dépôt, label court (« metserv : pile 1/7 → 7/7, 4/7 fusionnées »). Jamais un enfant par MR. Une ligne de details par MR : « main ← 🔀 !420 1/7 sujet (#59909) : CI KO » ; une MR empilée sur la précédente : « ↳ 🔀 !421 … », indentée de 2 espaces par niveau. Devant chaque !N, l'état lu dans GitLab : 📝 brouillon, 🔀 ouverte, 🟣 fusionnée, ⛔ fermée. Pas de ligne de légende.
- Liens : chaque !N et #N cité dans les details a une entrée dans links de son Item, libellé = le numéro seul (« !420 », « #59909 ») ; il devient cliquable dans la ligne. Les autres liens (job KO…) ont un libellé libre et s'affichent dessous.
- tickets : Ticket = { id, title, href, state, children?: [Ticket] }, en arbre parent/enfants comme dans l'outil de tickets. state = statut : 🆕 nouveau, 🔄 en cours, 👀 à vérifier, ✅ résolu ou fermé.`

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

  on('prompt.compose', async ($, e, next) => {
    const { sections } = await next(e)
    if (!topoFile.startsWith('/')) topoFile = await topoPath($)
    return { sections: [...sections, { id: 'topo-sidebar:format', text: formatRules(topoFile), scope: 'session' as const }] }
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

    // Seule la première phase en cours (🔶) est mise en avant, en violet gras ; les autres 🔶 restent en texte normal.
    const currentId = topo.phases.find(p => p.state === '🔶')?.id

    // Phases numérotées « N. … » renumérotées à l'affichage dans l'ordre (0, 1, 2…), sans trou.
    const labels = new Map<string, string>()
    let n = 0
    for (const p of topo.phases) {
      const m = p.label.match(/^\d+\.\s+(.*)$/)
      if (m) labels.set(p.id, `${n++}. ${m[1]}`)
    }

    // Pilule : un mot en capitales sur fond coloré, texte blanc.
    const pill = (label: string, color: string) => (
      <Text backgroundColor={color} color="#FFFFFF" bold> {label.toUpperCase()} </Text>
    )
    // Section : bandeau pilule + trait sur toute la largeur. Repliable d'un clic si `id` est donné.
    const cols = Math.max(24, (e.props as { bodyColumns?: number }).bodyColumns ?? 40)
    const section = (label: string, color: string, body: JSX.Element | JSX.Element[], id?: string) => {
      const closed = id ? open.includes(`closed:${id}`) : false
      const rule = '─'.repeat(Math.max(2, cols - label.length - 5))
      const header = (
        <Text>
          {pill(label, color)}
          <Text color={color}> {rule}</Text>
          {id ? <Text color={PALETTE.grey}> {closed ? '▸' : '▾'}</Text> : null}
        </Text>
      )
      return (
        <Box flexDirection="column" marginTop={1}>
          {id ? <Button key={`sec-${id}`} plain onPress={() => toggle(`closed:${id}`)}>{header}</Button> : header}
          {!closed && <Box flexDirection="column" marginTop={1}>{body}</Box>}
        </Box>
      )
    }

    const links = (list: Link[] | undefined, indent: string) =>
      list?.map(link => (
        <Text>{indent}<Link href={link.href}><Text color={PALETTE.cyan}>↗ {link.label}</Text></Link></Text>
      ))

    // Ligne de détail : !MR et #ticket cliquables, emojis d'état traduits en glyphes colorés.
    const detailLine = (line: string, hrefs: Map<string, string>, indent: string) => (
      <Text>
        <Text color={PALETTE.grey}>{indent}</Text>
        {line.split(NUMBER).flatMap(part => {
          const href = hrefs.get(part)
          if (href) return [<Link href={href}><Text color={PALETTE.cyan}>{part}</Text></Link>]
          return part.split(INLINE_RE).map(bit => {
            const inline = INLINE[bit]
            return inline ? <Text color={inline.color}>{inline.glyph}</Text> : <Text dimColor>{bit}</Text>
          })
        })}
      </Text>
    )

    // Un élément de la frise : nœud coloré, libellé, et à droite ▸ (replié) ou ▾ (déplié).
    // `guide` est le préfixe des lignes en dessous : la ligne verticale │ de la frise.
    const row = (item: Item, guide: string, isLast: boolean, isFirst = false): JSX.Element => {
      const isOpen = open.includes(item.id)
      const node = nodeOf(item.state)
      const hrefs = hrefsByNumber(item.links)
      const inline = new Set(
        (item.links ?? []).filter(link => item.details?.some(line => line.split(NUMBER).includes(numberOf(link) ?? ''))),
      )
      const canOpen = Boolean(item.children?.length || item.details?.length || item.links?.length)
      // Sous-éléments décalés de 5 colonnes : leur pastille tombe sous le libellé du parent, +2.
      const below = guide + (isLast ? '     ' : '│    ')
      return (
        <Box flexDirection="column" key={item.id} marginTop={!guide && !isFirst ? 1 : 0}>
          <Box flexDirection="row" justifyContent="space-between">
            <Box flexGrow={1} flexShrink={1}>
            <Button key={item.id} plain onPress={() => toggle(item.id)}>
              <Text color={PALETTE.grey}>{guide}</Text>
              <Text color={node.color}>{node.glyph}</Text>
              {'  '}
              <Text bold={item.id === currentId} color={item.id === currentId ? PALETTE.violet : undefined} dimColor={node.dim}>
                {labels.get(item.id) ?? item.label}
              </Text>
            </Button>
            </Box>
            <Box flexShrink={0} marginLeft={1}>
              <Text color={PALETTE.grey}>{canOpen ? (isOpen ? '▾' : '▸') : ' '}</Text>
            </Box>
          </Box>
          {isOpen && item.details?.map(line => detailLine(line, hrefs, below))}
          {isOpen && links(item.links?.filter(link => !inline.has(link)), below)}
          {isOpen && item.children?.map((child, i) => row(child, below, i === item.children!.length - 1))}
        </Box>
      )
    }
    const timeline = (items: Item[]) => items.map((item, i) => row(item, '', i === items.length - 1, i === 0))

    // Arbre des tickets : ├─ / └─ devant chaque enfant.
    const ticketRows = (list: Ticket[], prefix: string, isRoot: boolean): JSX.Element[] =>
      list.flatMap((t, i) => {
        const last = i === list.length - 1
        const branch = isRoot ? '' : last ? '└─ ' : '├─ '
        const childPrefix = isRoot ? '' : prefix + (last ? '   ' : '│  ')
        const inline = INLINE[t.state ?? '']
        return [
          <Text key={t.id}>
            <Text color={PALETTE.grey}>{prefix}{branch}</Text>
            {inline ? <Text color={inline.color}>{inline.glyph} </Text> : t.state ? `${t.state} ` : ''}
            <Link href={t.href}><Text color={PALETTE.cyan}>#{t.id}</Text></Link>
            <Text> {t.title}</Text>
          </Text>,
          ...ticketRows(t.children ?? [], childPrefix, false),
        ]
      })

    const counted = topo.phases.filter(p => p.state !== '➖')
    const done = counted.filter(p => p.state === '✅').length

    return (
      <Box flexDirection="column">
        <Box flexDirection="column" marginBottom={1}>
          <Text>
            {pill('Topo', PALETTE.violet)}
            <Text color={PALETTE.grey}>  {done}/{counted.length} phases</Text>
          </Text>
          {topo.ticket && (
            <Box marginTop={1}>
              <Link href={topo.ticket.href}><Text bold>{topo.ticket.label}</Text></Link>
            </Box>
          )}
        </Box>
        {timeline(topo.phases)}
        {topo.next && section('Next', PALETTE.pink, [
          <Text>{topo.next.text}</Text>,
          ...(links(topo.next.links, '') ?? []),
        ])}
        {topo.branches?.length ? section('Branches', PALETTE.mint, timeline(topo.branches), 'branches') : null}
        {topo.tickets?.length ? section('Tickets', PALETTE.cyan, ticketRows(topo.tickets, '', true), 'tickets') : null}
      </Box>
    )
  })
}
