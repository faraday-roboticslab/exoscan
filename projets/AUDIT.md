# EXOSCAN — Registre des revues

## Points de suivi scientifique et de qualité
- À documenter : Évaluer les performances par type de transit et couverture temporelle.
- À documenter : Documenter les contrôles indisponibles et les limites de classification.
- À documenter : Conserver les jeux d'essai et les résultats de référence reproductibles.

## Observations ouvertes (2026-11-29 16:53 UTC, Claude, commit `2d96412`)

ID | Gravité | Source / fichier | Constat | Correction proposée | Statut | Réviseur | Référence.

EX-01 | Moyenne | docs/BENCHMARK.md | Sur 1 020 courbes, 49 faux positifs connus sur 252 sont classés « sérieux » et 87 courbes sur 324 sans planète déclarent un signal ; le document donne des intervalles d'environ plus ou moins 10 points. Résultats rapportés, non rejoués. | Conserver ces limites visibles dans le produit et dans VALIDATION. | Ouvert | Claude | bench/results-1020.json
EX-02 | Haute | docs/BENCHMARK.md, api/_engine.js | Le pilote du banc n'est pas versionné. `bench/results-1020.json` est ajouté dans le même commit `2d96412` qui modifie `api/_engine.js` : rien ne prouve que les résultats correspondent au moteur modifié. | Versionner le pilote et la liste des cibles ; consigner dans le JSON le commit du moteur utilisé. | Ouvert | Claude | 2d96412

## Format d'une observation
Identifiant | Gravité | Fichier et commit | Constat | Correction proposée | Statut | Réviseur | Résultat vérifié.

Les détails sensibles et les identifiants privés ne sont pas publiés dans ce dépôt public. Aucune anomalie n'est marquée résolue sans référence au correctif.
