# Skills

Skills GitHub Copilot CLI pour ORME Prescription.

## Principe

Un skill n'existe que s'il apporte une connaissance propre à nos dépôts que
l'agent ne peut pas deviner. Analyse de ticket, implémentation, tests, review
et création de PR se font par demande directe à l'agent : il applique déjà les
bonnes pratiques génériques, et les règles d'ORME sont dans les instructions du
dépôt `orme-prescription` (`.github/copilot-instructions.md`,
`.github/instructions/`), qu'il lit automatiquement.

## Installation

Depuis la racine de `presc-workflows-tools`, avec `orme-prescription` dans le même
dossier parent :

```bash
bash skills/setup.sh
```

Le setup installe des liens personnels dans `~/.copilot/skills/` et retire les
liens des skills supprimés. Voir [SETUP.md](SETUP.md) pour les prérequis, la
migration, les copies locales et la désinstallation.

## Catalogue

| Commande | Usage |
|---|---|
| `/gsupport-analyze <GSUPPORT-XXXXX>` | Qualifie une remontée client, lit commentaires et pièces jointes et produit `<KEY>-analyse.md`, sans branche ni PR |

`gsupport-analyze` conserve pour l'instant sa configuration Jira Server/PAT.

`update-lib` est un script shell, pas un skill :
voir le [catalogue des scripts](../scripts/README.md#update-lib).

## Skills retirés

| Commande retirée | Remplacement |
|---|---|
| `/task-start`, `/task-analyze`, `/task-implement` | Demande directe à l'agent |
| `/test-check`, `/test-implement`, `/task-test`, `/code-lint` | Demande directe à l'agent ; règles de test dans les instructions d'`orme-prescription` |
| `/code-review` | Demande directe à l'agent ou review intégrée de Copilot CLI |
| `/pr-create` | Demande directe à l'agent ; le format du titre est imposé par le linter de PR d'`orme-prescription` |
| `/pr-fix-build`, `/story-architecture-diagram` | Aucun |

Relancer le setup après mise à jour : il retire uniquement les anciens liens
personnels qui pointent vers ce même dépôt. Les copies et liens d'autres sources
ne sont pas supprimés. Voir la [procédure de migration](SETUP.md#migration).

## Contribuer

Chaque skill est un dossier contenant un `SKILL.md` normatif. Les fichiers
`config.json` éventuels portent les connaissances spécifiques, et
`ARCHITECTURE.md` décrit les flux des skills qui en disposent. Toute
modification de flux doit mettre à jour ce diagramme dans le même commit.

Pour vérifier l'installation sans toucher aux skills actifs :

```bash
bash skills/tests/setup.test.sh
```
