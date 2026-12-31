# Story Time : notes pour qui modifie le code

App Android de jeu de rôle avec LLM local (LM Studio sur le PC). Textes de l'app en français, tutoiement, pas de tiret cadratin.

- `web/` est chargé dans une WebView (origine `https://app.storytime`). JS natif en modules, sans étape de compilation, sans dépendance.
  `natif.js` parle à `window.Android` (voir `Bridge.java`). `recit.js` fabrique le prompt. `pc.js` gère la connexion et les modèles conseillés.
- Pousser sur `main` lance `.github/workflows/publier.yml`, qui publie `web.zip`, l'APK, l'exe et `version.json`. L'app et l'exe lisent `releases/latest/download/version.json`.
- Si `web/` a besoin d'une nouvelle fonction de `Bridge.java`, augmenter `android/VERSION` **et** `web/MIN_APK`.
- Toute modification de `android/` : augmenter `android/VERSION`. Il faut les secrets `KEYSTORE_B64` et `KEYSTORE_PASS` (clé gardée par Arthur, jamais dans le dépôt). Une autre clé rendrait l'APK impossible à mettre à jour.
- Toute modification de `pc/` : augmenter `pc/VERSION`, sinon l'exe installé ne se met pas à jour.
- Chargement des modèles : `pc/reglage.go` passe par `lms load --gpu max --parallel 1`, puis mesure la vitesse. Ne pas revenir au chargement REST seul : LM Studio y prépare 4 conversations, et Gemma 4 31B déborde de 24 Go (1 jeton/s mesuré chez Arthur).
- Si l'app dépend d'une nouveauté du compagnon, augmenter aussi `PC_VOULU` dans `web/js/pc.js`.
- Tirage : `repeat_penalty` à 1 et tirage strict (`etat.js`). Au-dessus, Artemis sortait des mots collés ou en arabe. `recit.intrus` coupe la réponse au premier caractère d'un autre alphabet et la fait reprendre.
- Une réponse n'est complète que si `finish_reason` ou `[DONE]` est arrivé. Sinon `chat.js` la reprend tout seul (`recit.reprise`, `reculer`, `coller`). `DELAIS` dans `pc.js` borne chaque attente.
- Le compagnon garde le PC éveillé tant que le téléphone s'en sert (`stayAwake`).
- Livres-jeux (« Aventures ») : `aventure.js` est le moteur, sans interface. L'app décide de la structure (chapitres, issue de chaque choix, dés, vie, boucles, fins) dans `composer` et `avancer`, avant que le modèle n'écrive. Le modèle reçoit un plan secret fixe, les résumés et les 4 dernières pages. `livres.js` contient les écrans.
- Une page est liée à son parent et au choix fait : rejouer le même choix redonne la même page. Mort définitive, seulement les choix proposés (demande d'Arthur).
- `plume.js` : `ecrire` (texte avec reprises, aussi utilisé par le chat) et `demander` (JSON selon un schéma, trois essais).
- Les livres sont dans une base à part (`storytime-livres`) pour que l'ancienne interface de secours reste compatible.
- Changer un réglage par défaut : augmenter `version` dans `etat.js` et migrer les valeurs non modifiées.
- Compilation Android avec les outils d'Ubuntu et l'API 23 : les API plus récentes passent par la réflexion. `targetSdk` reste à 34.
- Ne pas retirer de `recit.js` la règle sur les personnages mineurs.
- Tests : `STORYTIME_DATA` et `STORYTIME_LMS` permettent de lancer le compagnon sous Linux avec un faux `lms`.
