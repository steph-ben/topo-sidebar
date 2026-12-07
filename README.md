# topo-sidebar

Mod Claude Code qui affiche, dans une sidebar à droite du chat, le topo d'un chantier : phases, tâches, état, liens vers le ticket, les MR et les pipelines, et la prochaine action. Chaque phase et chaque tâche se déplie d'un clic ; les sections Branches et Tickets se replient d'un clic sur leur bandeau.

![Sidebar topo à droite d'une session Claude Code](docs/screenshot.png)

La sidebar se place à droite du chat :

```
┌─ Claude Code ─────────────────────────────┬─ Topo #1234 ─────────────────┐
│                                           │ Ticket                       │
│ > fais-moi un topo                        │ ↗ #1234 Cache des prévisions │
│                                           │                              │
│ ● La phase 5 avance : la revue de         │ ▸ ✅ 0. Conception           │
│   sécurité est faite, l'image du worker   │ ▸ ✅ 1. Stratégie            │
│   attend son job manuel.                  │ ▸ ✅ 2. Design               │
│                                           │ ▸ ✅ 3. Plan                 │
│                                           │ ▸ ✅ 4. Implémentation       │
│                                           │ ▾ 🔶 5. Vérification         │
│                                           │   ▸ ✅ Revue de sécurité     │
│                                           │     ⏳ Relecture corrections │
│                                           │   ▾ 🔶 Image worker          │
│                                           │         ↗ Pipeline 9876 api  │
│                                           │ ▸ ⏳ 6. Livraison            │
├───────────────────────────────────────────┤                              │
│ >                                         │ Next                         │
│                                           │ ↗ Pipeline 9876 api          │
└───────────────────────────────────────────┴──────────────────────────────┘
```

Exemple de vue détaillé, avec la phase 5 et deux de ses tâches dépliées :

```
Ticket
↗ #1234 Cache des prévisions

▸ ✅ 0. Conception
▸ ✅ 1. Stratégie
▸ ✅ 2. Design
▸ ✅ 3. Plan
▸ ✅ 4. Implémentation
▾ 🔶 5. Vérification
    Revue faite, recette pas commencée
  ▸ ✅ Revue de sécurité
    ⏳ Relecture corrections
  ▸ ⏸ Test de charge
  ▾ ✅ Image de branche
        Testée
        ↗ MR 42 api (brouillon)
  ▾ 🔶 Image worker
        Job manuel à lancer
        ↗ Pipeline 9876 api
▸ ⏳ 6. Livraison

Next
Lancer le job manuel du
↗ Pipeline 9876 api
```

États dans le JSON : ✅ fait, 🔶 en cours, ⏳ à faire, ⏸ de côté, ➖ retiré, affichés ● ◉ ○ ◌ ⊘. MR (devant `!N`) : 🔀 ouverte, 📝 brouillon, 🟣 fusionnée, ⛔ fermée, affichés ◆ ◇ ◈ ✕. Tickets : 🆕 🔄 👀 ✅, affichés ○ ◑ ◕ ●. Couleurs : menthe terminé, violet en cours, gris à faire, ambre attend quelqu'un, rose bloqué. ▸ se déplie, ▾ se replie, ↗ ouvre le lien.

Il y a un topo par ticket, dans `~/.cache/topo-sidebar/topos/<nom>.json`. Chaque session affiche le sien, même si plusieurs sessions tournent dans le même dossier : son nom est écrit dans `~/.cache/topo-sidebar/sessions/<id de la session>`. Deux sessions sur le même ticket voient le même topo. Un `/clear` garde le topo de la session, un `/resume` retrouve celui de la session reprise. Les fichiers sont relus toutes les 2 secondes. Format : `{ "ticket": {label, href}, "phases": [{id, state, label, details?, links?, children?}], "next": {text, links?}, "branches": [même format que phases], "tickets": [{id, title, href, state?, children?}] }`. Sans topo, la sidebar le dit. Le mod ajoute ce format au prompt système de chaque session : toute session qui met son topo à jour l'écrit dans le bon fichier et au bon format.

Après le Next, deux sections facultatives, titrées en couleur : `⎇ Branches git` (un élément dépliable par dépôt, comme les phases) et `🎫 Tickets Redmine` (arborescence parent/enfants via `children`).

## Installation

Au prompt d'une session Claude Code dans un terminal :

```
/plugin install topo-sidebar --marketplace steph-ben/topo-sidebar
```

Répondez `y` pour ajouter la marketplace, puis choisissez une portée.

Depuis un shell :

```
claude plugin install topo-sidebar --marketplace steph-ben/topo-sidebar
```

Dans l'application de bureau, où `/plugin` ne fonctionne pas : cliquez sur + à côté de la zone de saisie, puis Plugins, Add marketplace avec `steph-ben/topo-sidebar`, puis Add plugin.

## Utilisation

La sidebar ne s'ouvre pas toute seule : tapez `/topo`. La commande liste aussi les topos, le plus récent d'abord. `/topo 59909` affiche ce topo dans la session courante.
