# topo-sidebar

Mod Claude Code qui affiche, dans une sidebar à droite du chat, le topo d'un chantier : phases, tâches, état, liens vers le ticket, les MR et les pipelines, et la prochaine action. Chaque phase et chaque tâche se déplie d'un clic, ou d'un chiffre (0 à 6) quand la sidebar a le focus (`Ctrl+X` puis `Tab`).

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

États : ✅ fait, 🔶 en cours, ⏳ à faire, ⏸ de côté, ➖ retiré. ▸ se déplie, ▾ se replie, ↗ ouvre le lien.

Le contenu est une démo figée, avec un chantier fictif : modifiez `PHASES` dans `hooks/register.tsx` pour y mettre le vôtre.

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

La sidebar s'ouvre au démarrage si le terminal fait au moins 144 colonnes. Sinon, tapez `/topo`.
