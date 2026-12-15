# Mettre Ma Caisse en ligne (GitHub Pages, gratuit, HTTPS)

Pas de ligne de commande Git à apprendre : tout se fait dans le navigateur, par glisser-déposer.

## ⚠ La règle la plus importante

Les données de ta mère sont rangées **dans son téléphone, sous l'adresse du site**.
Si l'adresse change (autre nom de compte, autre nom de dépôt, autre hébergeur),
l'appli repart vide à la nouvelle adresse. Elle doit alors restaurer une sauvegarde.

→ Choisis le nom du compte et du dépôt **une fois pour toutes**.

## A. Ce que tu fais toi-même, une seule fois (environ 15 minutes)

1. **Créer le compte** : va sur https://github.com/signup.
   - Mets ton e-mail, un mot de passe et un nom d'utilisateur. Ce nom apparaîtra dans l'adresse.
   - Confirme avec le code reçu par e-mail.
2. **Créer le dépôt** : en haut à droite, touche **+**, puis **New repository**.
   - Repository name : `ma-caisse`.
   - Coche **Public**. GitHub Pages gratuit l'exige. Le code est alors visible, mais aucune donnée de ta mère n'y est : elles restent dans son téléphone.
   - Clique **Create repository**.
3. **Fabriquer les fichiers** : dans le dossier du projet, lance `npm run build`. Les fichiers à envoyer se trouvent dans le dossier `dist`.
4. **Envoyer les fichiers** : sur la page du dépôt, clique le lien **uploading an existing file**.
   - Ouvre le dossier `dist`, sélectionne **tout son contenu** (pas le dossier lui-même) et glisse-le dans la page.
   - Vérifie qu'il y a bien `index.html`, `sw.js`, `manifest.webmanifest` et le dossier `assets`.
   - Clique **Commit changes**.
5. **Allumer le site** : dans le dépôt, va dans **Settings**, puis **Pages**.
   - Source : **Deploy from a branch**.
   - Branch : **main**, dossier **/ (root)**, puis **Save**.
6. Attends 1 à 3 minutes. L'adresse s'affiche en haut de la page Pages : `https://<ton-nom>.github.io/ma-caisse/`.
7. Ouvre cette adresse sur **ton** téléphone d'abord (voir la liste d'essai), puis sur celui de ta mère.

## B. Installer sur le téléphone de ta mère (avec connexion)

1. Ouvre l'adresse dans **Chrome**.
2. Touche le menu **⋮**, puis **Installer l'application** (ou **Ajouter à l'écran d'accueil**). Une icône « Ma Caisse » apparaît.
3. Ouvre l'appli **depuis l'icône**, attends que la page Jour s'affiche, puis ferme-la. Elle marche maintenant sans réseau.

## C. Envoyer une nouvelle version plus tard

1. Lance `npm run build`.
2. Dans le dépôt, clique **Add file**, puis **Upload files**, glisse tout le contenu de `dist` et clique **Commit changes**. Les fichiers de même nom sont remplacés. Les anciens fichiers de `assets` peuvent rester : ils ne gênent pas.
3. À la prochaine ouverture avec réseau, ta mère voit le bandeau « Nouvelle version prête. Tes données restent. ».
   - Si elle touche **Mettre à jour**, la nouvelle version s'affiche tout de suite.
   - Si elle ignore le bandeau, la nouvelle version s'affiche dès qu'elle ferme puis rouvre l'appli.
   - Elle n'a jamais rien à vider. GitHub garde les fichiers en cache jusqu'à 10 minutes, donc le bandeau peut arriver avec un peu de retard.
4. Avant une grosse mise à jour, fais-lui faire une **sauvegarde** (par prudence).

## Ce que je n'ai pas fait

Je n'ai créé aucun compte et je n'ai rien envoyé en ligne. Les étapes A et B sont à faire par toi.
