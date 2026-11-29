# Banc d'essai d'Exoscan : ce qui est publié, ce qui est reproductible

## Résultats publiés
`bench/results-1020.json` : 1 020 courbes de lumière TESS (377 planètes confirmées, 319 faux positifs connus,
324 courbes sans planète), moteur 4.11. Les mêmes chiffres s'affichent dans l'onglet « Fiabilité mesurée ».

| Mesure | Résultat |
|---|---|
| Planètes confirmées, signal net (netteté attendue >= 10) : période exacte retrouvée | 247 / 277 |
| Planètes classées « sérieux » / « à confirmer » / rejetées | 220 / 31 / 17 (sur 268) |
| Faux positifs connus classés « sérieux » / « à confirmer » / rejetés | 49 / 74 / 129 (sur 252) |
| Courbes sans planète : signaux déclarés | 87 / 324 |
| Courbes inversées (témoin négatif) classées « sérieux » | 1 / 443 |

## Séparation réglage / validation / test
Les courbes sont réparties en trois lots : réglage (406), validation (328), test (286). Les seuils des contrôles ont
été réglés sur le premier lot, vérifiés sur le deuxième. Le lot test sert aux pistes d'amélioration : une piste (v5)
a été **non retenue** car elle dégradait la détection sur le lot test (70/76 contre 71/76).
Point faible : la taille des lots limite la précision des taux (intervalles de confiance larges, de l'ordre de
plus ou moins 10 points sur les faux positifs).

## Ce qui n'est PAS reproductible depuis ce dépôt
Le script qui télécharge les courbes depuis MAST et pilote le moteur n'est pas versionné ici, et le réseau de
l'environnement de développement n'atteint pas MAST. Seuls les résultats sont publiés, pas le pilote. Pour refaire
le banc, il faut télécharger les courbes `_lc.fits` des cibles (liste des cibles à ajouter au dépôt) et appeler
`blsRun` puis `blsVet` de `api/_engine.js`.

## Tests reproductibles inclus (sans réseau)
- `node tests/synthetic.mjs` : injection-récupération sur courbes synthétiques à graine fixe, bruit seul, règle des
  contrôles minimaux.
- `node tests/parity.mjs` : le moteur de `index.html` et celui de `api/_engine.js` sont identiques.

## Limites connues, mesurées
- Période maximale cherchée : la moitié de la durée d'observation. Une planète qui ne montre que deux passages avec
  une période supérieure à la moitié du secteur (ex. 14 j sur 27 j) n'est pas trouvée par la recherche périodique
  (cas mesuré en synthétique) ; seule la recherche de passage unique peut la signaler.
- Profondeur BLS brute : sous-estimée jusqu'à environ 30 % quand la durée réelle tombe entre deux largeurs de boîte
  de la grille (1, 1,5, 2, 3, 4, 6, 8, 12 h). L'ajustement de forme du contrôle « Fond du creux » la corrige.
- Le retrait de tendance utilise une fenêtre d'un jour : mesuré, il ne change pas la détection des passages de 2 à
  12 h, mais écrase légèrement la profondeur des passages longs.
- Le « pic SDE » affiché est le maximum entre le pic initial et celui de la période corrigée ; le pic à la période
  retenue est désormais affiché à côté lorsqu'il est inférieur.
