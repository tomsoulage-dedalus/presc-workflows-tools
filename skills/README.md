# Skills de développement

Skills GitHub Copilot CLI pour ORME Prescription : analyse Jira, implémentation,
tests, review et publication. Les conventions du dépôt cible restent prioritaires.

## Installation

Depuis la racine de `presc-workflows-tools`, avec `orme-prescription` dans le même
dossier parent :

```bash
bash skills/setup.sh
```

Le setup installe des liens personnels dans `~/.copilot/skills/`.
Voir [SETUP.md](SETUP.md) pour les prérequis, la migration, les copies locales
et la désinstallation.

Pour les trois skills du parcours principal, le [contrat commun](WORKFLOW.md)
définit la résolution du ticket, les autorisations, l'accès Jira, la convention
de branche, le périmètre Git et le choix des outils de vérification.

## Parcours principal : trois skills

L'analyse et l'implémentation se font par demande directe à l'agent, après
validation de l'approche. Les skills prennent le relais ensuite.

| Commande | Responsabilité | Limite |
|---|---|---|
| `/task-test` | Lance les tests impactés, ajoute les cas utiles manquants et diagnostique les échecs | Ne modifie pas les attentes pour masquer une régression |
| `/code-review` | Relit le périmètre complet, front et back, en cherchant les défauts démontrables | Lecture seule, y compris pour les leçons |
| `/pr-create` | Commit et pousse les changements approuvés si nécessaire, puis crée une PR draft | Publication uniquement sur demande explicite |

Le workflow inclut les commits de la branche **et** les changements staged,
unstaged et nouveaux fichiers. La base et les commandes viennent du dépôt et
de ses configurations, pas d'un `main...HEAD` ou d'un runner Jest imposé.

```mermaid
flowchart TD
    IMPLEMENT["Implémentation validée"] --> TEST["task-test : régressions et cas manquants"]
    TEST --> TEST_OK{"Vérifications concluantes ?"}
    TEST_OK -- Non --> DIAGNOSE["Diagnostiquer et faire valider les corrections nécessaires"]
    DIAGNOSE --> IMPLEMENT
    TEST_OK -- Oui --> REVIEW["code-review : lecture seule"]
    REVIEW --> REVIEW_OK{"Corrections nécessaires ?"}
    REVIEW_OK -- Oui --> DIAGNOSE
    REVIEW_OK -- Non --> PUBLISH{"Publication demandée ?"}
    PUBLISH -- Oui --> PR["pr-create : commit, push et PR draft"]
    PUBLISH -- Non --> STOP["Conserver les changements localement"]
```

Les étapes ne s'enchaînent pas sans respecter leurs autorisations. Un contrôle
bloqué ou aucun test exécuté n'est jamais présenté comme un succès.

## Exemples

```text
/task-test
/code-review
```

Les tests utilisent les runners réels des modules, notamment Vitest si la
configuration Angular le prévoit. La review couvre aussi le Java et ne modifie
ni le code ni `.copilot/lessons.md`.

```text
/pr-create
```

Publie les seuls changements approuvés vers la base réelle du dépôt.
Pour ORME avec ticket Jira, conserve les titres `feat(HORME-XXXX): ... /fixed`
ou `fix(ORBISBUG-XXXX): ... /fixed` et le label `WORKFLOWS`.
Un autre dépôt sans Jira n'est pas forcé à utiliser ces conventions.

## Migration des anciennes commandes

| Commande retirée | Remplacement |
|---|---|
| `/task-start`, `/task-analyze`, `/task-implement` | Demande directe à l'agent ; convention de branche dans `WORKFLOW.md` |
| `/test-check`, `/test-implement` | `/task-test` |
| `/code-lint` | Formatage/lint intégrés à `/task-test`, ou commandes habituelles du projet |
| `/pr-fix-build`, `/story-architecture-diagram` | Aucun |

Ces commandes sont retirées, pas conservées comme alias. Relancer le setup
après mise à jour : il retire uniquement les anciens liens
personnels qui pointent vers ce même dépôt. Les copies et liens d'autres sources
ne sont pas supprimés. Voir la [procédure de migration](SETUP.md#migration).

## Skills spécialisés conservés

| Commande | Usage |
|---|---|
| `/gsupport-analyze <GSUPPORT-XXXXX>` | Qualifie une remontée client, lit commentaires et pièces jointes et produit `<KEY>-analyse.md`, sans branche ni PR |

Le contrat commun ne remplace pas les contrats de ces skills spécialisés.
`gsupport-analyze` conserve pour l'instant sa configuration Jira Server/PAT :
sa migration Cloud n'est pas incluse ici. Les trois skills du parcours principal
documentent Cloud (e-mail et API token) et Server (PAT).

`update-lib` est un script shell, pas un skill :
voir le [catalogue des scripts](../scripts/README.md#update-lib).

## Contribuer

Chaque skill est un dossier contenant un `SKILL.md` normatif. Pour les trois skills
du parcours principal, `WORKFLOW.md` fait aussi partie du contrat et doit être
distribué avec eux. Les fichiers `config.json` éventuels portent les connaissances
spécifiques, et `ARCHITECTURE.md` décrit les flux des skills qui en disposent.

Toute modification de flux doit mettre à jour le diagramme correspondant dans
le même commit : celui de cette page pour le parcours principal, et
`ARCHITECTURE.md` s'il existe pour le skill concerné. Valider les diagrammes
Mermaid avant de committer. Une modification visible pour l'utilisateur doit
aussi mettre à jour le catalogue et les exemples.

Pour vérifier l'installation sans toucher aux skills actifs :

```bash
bash skills/tests/setup.test.sh
```
