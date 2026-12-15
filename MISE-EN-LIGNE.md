# Ma Caisse en ligne

- Adresse de l'appli : https://dabgofranck.github.io/ma-caisse/
- Dépôt : https://github.com/dabgofranck/ma-caisse (public : le code seulement, aucune donnée de la famille)

## ⚠ Règle la plus importante

Les données de l'utilisatrice sont rangées **dans son téléphone, sous cette adresse**.
Ne renomme jamais le dépôt et ne change pas d'hébergeur : à une autre adresse, l'appli repartirait vide.
Il faudrait alors restaurer une sauvegarde.

## Envoyer une nouvelle version

1. Enregistre les modifications, puis, dans VS Code, ouvre **Contrôle de code source**. Écris un message et clique **Valider**, puis **Synchroniser**.
   En ligne de commande, c'est la même chose : `git add -A && git commit -m "..." && git push`.
2. GitHub fait le reste, en 1 à 2 minutes. Il vérifie les calculs (tests), fabrique l'appli et la met en ligne.
   Tu peux suivre l'avancement dans l'onglet **Actions** du dépôt. Une croix rouge veut dire que rien n'a été mis en ligne : l'ancienne version reste.
3. Sur le téléphone, à la prochaine ouverture avec réseau, le bandeau « Nouvelle version prête. Tes données restent. » apparaît.
   - Si elle touche **Mettre à jour**, la nouvelle version s'affiche tout de suite.
   - Sinon, elle s'affiche à la réouverture suivante de l'appli.
4. Avant une grosse mise à jour, fais-lui faire une sauvegarde (par prudence).

## Installer sur un téléphone Android

1. Ouvre l'adresse dans **Chrome**, avec du réseau.
2. Touche **⋮**, puis **Installer l'application**.
3. Ouvre l'appli par l'icône une première fois. Elle marche ensuite sans réseau.
