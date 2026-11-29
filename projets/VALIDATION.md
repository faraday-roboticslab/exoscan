# EXOSCAN — Validations

Les chiffres des précédents bancs ont été rapportés par le développeur. Aucun nouveau banc n'a été exécuté pour cette initialisation. Associer les résultats au commit et distinguer réglage et validation indépendante.

| Date UTC | Version / commit | Méthode et jeu de données | Résultat | Référence | Agent |
|---|---|---|---|---|---|
| 2026-11-29 | 585d4f2dc5b6 | Initialisation documentaire | Aucun test exécuté | — | ChatGPT |
| 2026-11-29 | 2d96412 | `node tests/parity.mjs` (moteur navigateur contre moteur serveur) | OK, 13 fonctions identiques | tests/parity.mjs | Claude |
| 2026-11-29 | 2d96412 | `node tests/synthetic.mjs` (injection-récupération à graine fixe, bruit seul, règle des contrôles minimaux), environ 85 s | OK : 16/16 transits injectés retrouvés à la bonne période ; bruit blanc 0/20 alertes ; le bruit corrélé passe l'étape BLS seule (20/20), son rejet par le contrôle dédié n'est pas testé ici | tests/synthetic.mjs | Claude |
| 2026-11-29 | 2d96412 | Banc de 1 020 courbes TESS, moteur « 4.11 » | Rapporté par le développeur, non rejoué : 247/277 périodes exactes sur signaux nets ; 49/252 faux positifs connus classés « sérieux » ; 87/324 courbes sans planète avec signal ; 1/443 courbes inversées classées « sérieux » | docs/BENCHMARK.md, bench/results-1020.json | Développeur (non vérifié) |
