# topo-sidebar

Mod Claude Code qui affiche, dans une sidebar à droite du chat, le topo d'un chantier : phases, tâches, état, liens vers le ticket, les MR et les pipelines, et la prochaine action. Chaque phase et chaque tâche se déplie d'un clic, ou d'un chiffre (0 à 6) quand la sidebar a le focus (`Ctrl+X` puis `Tab`).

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
