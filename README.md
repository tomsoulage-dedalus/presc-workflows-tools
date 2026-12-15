# presc-workflows-tools

Outils de développement pour ORME Prescription : skills GitHub Copilot CLI,
scripts utilitaires et extensions Chrome.

| Documentation | Description |
|---|---|
| [Skills](skills/README.md) | Skills GitHub Copilot CLI |
| [Scripts](scripts/README.md) | Scripts utilitaires et documentation d'utilisation |
| [Extensions](extensions/README.md) | Extensions Chrome : reviewers GitHub, liens Jira, root causes et debug EDP |

## Skills

Les skills de workflow (`task-analyze`, `task-implement`, `task-test`,
`code-review`, `pr-create`, …) sont retirés : analyse, implémentation, tests,
review et PR se font par demande directe à l'agent, qui lit les instructions
d'`orme-prescription`. Seul `gsupport-analyze` est conservé.
Voir le [catalogue](skills/README.md).

## Extensions disponibles

| Extension | Fonctionnalités |
|---|---|
| [GitHub PR Reviewers](extensions/github-pr-reviewers/README.md) | Sélection ou tirage au sort d'un reviewer / assignee, gestion des indisponibilités et liens vers les tickets Jira |
| [Jira Root Cause](extensions/jira_root_cause/README.md) | Ajout et retrait des étiquettes de root cause sur les tickets Jira Cloud |
| [EDP PostMessage Debugger](extensions/edp-postmessage-extension/README.md) | Envoi des messages de debug EDP depuis une popup, sans passer par la console |

L'installation se fait en mode développeur, sans build. Voir le
[guide des extensions](extensions/README.md#installation).
