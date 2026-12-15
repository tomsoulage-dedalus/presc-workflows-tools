# presc-workflows-tools

Outils de développement pour ORME Prescription : skills GitHub Copilot CLI,
scripts utilitaires et extensions Chrome.

| Documentation | Description |
|---|---|
| [Skills](skills/README.md) | Skills GitHub Copilot CLI et workflow de développement |
| [Scripts](scripts/README.md) | Scripts utilitaires et documentation d'utilisation |
| [Extensions](extensions/README.md) | Extensions Chrome : reviewers GitHub, liens Jira, root causes et debug EDP |

## Workflow de développement

Trois skills couvrent la fin du parcours, après une implémentation validée :
`task-test` → `code-review` → publication explicite avec `pr-create`.

`task-analyze`, `task-implement`, `task-start`, `test-check`, `test-implement`,
`code-lint`, `pr-fix-build` et `story-architecture-diagram` sont retirés.
La convention de branche est dans le contrat commun.
Les skills spécialisés sont conservés.
Voir le [catalogue et la migration](skills/README.md#migration-des-anciennes-commandes).

## Extensions disponibles

| Extension | Fonctionnalités |
|---|---|
| [GitHub PR Reviewers](extensions/github-pr-reviewers/README.md) | Sélection ou tirage au sort d'un reviewer / assignee, gestion des indisponibilités et liens vers les tickets Jira |
| [Jira Root Cause](extensions/jira_root_cause/README.md) | Ajout et retrait des étiquettes de root cause sur les tickets Jira Cloud |
| [EDP PostMessage Debugger](extensions/edp-postmessage-extension/README.md) | Envoi des messages de debug EDP depuis une popup, sans passer par la console |

L'installation se fait en mode développeur, sans build. Voir le
[guide des extensions](extensions/README.md#installation).
