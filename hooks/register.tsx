import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

// Sidebar de démo : le topo d'un chantier fictif, en phases dépliables.
// Chaque phase et chaque tâche se déplie d'un clic, ou d'un chiffre (0-6) quand la sidebar a le focus.
const PANE = 'topo'
const TITLE = 'Topo #1234'

type Link = { label: string; href: string }
type Item = { id: string; state: string; label: string; details?: string[]; links?: Link[]; children?: Item[] }

const TICKET: Link = { label: '#1234 Cache des prévisions', href: 'https://tracker.example.com/issues/1234' }
const MR_42: Link = { label: 'MR 42 api (brouillon)', href: 'https://git.example.com/acme/api/-/merge_requests/42' }
const PIPELINE: Link = { label: 'Pipeline 9876 api', href: 'https://git.example.com/acme/api/-/pipelines/9876' }

const PHASES: Item[] = [
  { id: '0', state: '✅', label: '0. Conception', details: ['Livrable : spec.md'] },
  { id: '1', state: '✅', label: '1. Stratégie', details: ['Livrable : strategie.md'] },
  { id: '2', state: '✅', label: '2. Design', details: ['Livrable : decision.md', 'À faire valider par l\'équipe'] },
  { id: '3', state: '✅', label: '3. Plan', details: ['Livrable : plan.md'] },
  {
    id: '4', state: '✅', label: '4. Implémentation',
    details: ['Faite, relue, corrigée', '2 branches, pas de MR'],
    children: [
      {
        id: '4.api', state: '✅', label: 'api',
        details: ['feature/api/1234_cache', 'Pas poussée, pas de MR'],
        children: [
          { id: '4.1', state: '✅', label: '1. Clé de cache', details: ['Calculée depuis les', 'paramètres de la requête'] },
          { id: '4.2', state: '✅', label: '2. Expiration', details: ['Purge à chaque', 'nouveau run'] },
          { id: '4.3', state: '➖', label: '3. Préchargement', details: ['Retiré : inutile'] },
        ],
      },
    ],
  },
  {
    id: '5', state: '🔶', label: '5. Vérification',
    details: ['Revue faite, recette pas commencée'],
    children: [
      { id: '5.secu', state: '✅', label: 'Revue de sécurité', details: ['2 points importants,', '1 mineur'] },
      { id: '5.relec', state: '⏳', label: 'Relecture corrections' },
      { id: '5.perf', state: '⏸', label: 'Test de charge', details: ['Selon la recette'] },
      { id: '5.ci', state: '✅', label: 'Image de branche', details: ['Testée'], links: [MR_42] },
      { id: '5.img', state: '🔶', label: 'Image worker', details: ['Job manuel à lancer'], links: [PIPELINE] },
    ],
  },
  {
    id: '6', state: '⏳', label: '6. Livraison',
    details: ['2 MR, déploiement couplé'],
    children: [
      { id: '6.mr', state: '⏳', label: 'Push et MR api' },
      { id: '6.deploy', state: '⏳', label: 'Déploiement couplé', details: ['api + worker', 'Retour arrière prévu'] },
    ],
  },
]

const opened = atom({ plugin: 'topo-sidebar', key: 'opened' } as const, ['5'])

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'topo', description: 'Ouvre la sidebar du topo' })
    void $.ui.open({ id: PANE, title: TITLE })
    return next(e)
  })

  on('command.run', { command: 'topo' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })
    return { text: 'Sidebar topo ouverte.' }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const open = await read($, opened)
    const toggle = (id: string) =>
      update($, opened, list => (list.includes(id) ? list.filter(x => x !== id) : [...list, id]))

    const row = (item: Item, depth: number): JSX.Element => {
      const isOpen = open.includes(item.id)
      const canOpen = Boolean(item.details?.length || item.links?.length || item.children?.length)
      const indent = '  '.repeat(depth)
      const arrow = canOpen ? (isOpen ? '▾' : '▸') : ' '
      const hotkey = depth === 0 ? item.id : undefined
      return (
        <Box flexDirection="column" key={item.id}>
          <Button key={item.id} hotkey={hotkey} plain onPress={() => toggle(item.id)}>
            {indent}{arrow} {item.state} <Text bold={item.state === '🔶'} dimColor={item.state === '✅'}>{item.label}</Text>
          </Button>
          {isOpen && item.details?.map(line => <Text dimColor>{indent}    {line}</Text>)}
          {isOpen && item.links?.map(link => (
            <Text>{indent}    <Link href={link.href}>↗ {link.label}</Link></Text>
          ))}
          {isOpen && item.children?.map(child => row(child, depth + 1))}
        </Box>
      )
    }

    return (
      <Box flexDirection="column">
        <Box marginBottom={1} flexDirection="column">
          <Text bold>Ticket</Text>
          <Link href={TICKET.href}>↗ {TICKET.label}</Link>
        </Box>
        {PHASES.map(phase => row(phase, 0))}
        <Box marginTop={1} flexDirection="column">
          <Text bold>Next</Text>
          <Text>Lancer le job manuel du</Text>
          <Link href={PIPELINE.href}>↗ {PIPELINE.label}</Link>
        </Box>
      </Box>
    )
  })
}
