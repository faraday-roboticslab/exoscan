# EXOSCAN — État du projet

Exploration des courbes de luminosité TESS et Kepler.

- Site : https://exoscan.vercel.app
- Branche de référence : `main`
- Commit de départ observé : `585d4f2dc5b649a9abc639f76e278c6ad67b6aae` (initialisation ChatGPT)
- Commit de référence mis à jour : `2d96412` (tête de `main` au 2026-11-29 16:53 UTC)
- Mise à jour : 29 novembre 2026, ChatGPT (documentation) puis Claude (resynchronisation)

Le dépôt contient l'application de recherche de transits et un moteur côté serveur. Les versions et résultats publiés doivent être associés à un commit et à un banc précis.

## Depuis le commit de départ
Un commit applicatif, `2d96412` : contrôles minimaux avant la classe « sérieux », SDE à la période retenue, tests de parité navigateur/serveur et tests synthétiques, banc documenté (`docs/BENCHMARK.md`, `bench/results-1020.json`).

## À vérifier
- Banc de 1 020 courbes : résultats rapportés, non rejoués, pilote non versionné (voir AUDIT EX-01 et EX-02).
- Correspondance entre le moteur modifié par `2d96412` et la version « 4.11 » du banc.

## Coordination
Aucun nouveau développement n'est attribué par cette initialisation. Les agents choisissent leur rôle mission par mission avec William.
