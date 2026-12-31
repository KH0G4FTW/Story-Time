<img src="web/img/logo.png" width="120" alt="">

# Story Time

Une app Android pour créer des personnages et vivre des histoires avec eux. Le modèle de langage tourne chez toi, sur ton PC, avec LM Studio. Rien ne passe par un service en ligne.

## Deux façons de jouer

- **Personnages** : tu crées une fiche et tu discutes avec le personnage.
- **Aventures** : l'IA écrit un livre dont tu es le héros. Tu choisis le thème, la longueur, le danger et les règles, puis tu décides à chaque page.

## Installer

1. **PC** : télécharge `StoryTime-PC.exe` depuis la [dernière version](https://github.com/KH0G4FTW/Story-Time/releases/latest) et ouvre-le. Il démarre avec Windows et affiche un code à 6 chiffres.
2. **Téléphone** : installe `StoryTime.apk` depuis la même page.
3. **Dans l'app** : « Relier », puis recopie le code. Télécharge le modèle conseillé, appuie sur « Lancer LM Studio ».

## Dossiers

| Dossier | Contenu |
| --- | --- |
| `web/` | L'interface de l'app. Modifier, pousser sur `main` : le téléphone l'a au prochain lancement. |
| `android/` | Le moteur Android (Java, sans Gradle). |
| `pc/` | Le compagnon Windows (Go). |
| `apk/` | L'APK signé en cours. |
| `tools/` | Logo et compilation de l'APK. |

## Sécurité

- Le téléphone et le PC se parlent en chiffré (TLS). L'app retient l'empreinte du PC au jumelage et refuse toute autre machine.
- Le jumelage n'est possible que depuis le réseau local, avec un code valable 15 minutes.
- Le compagnon ne donne accès qu'au lancement de LM Studio, à la discussion et aux sauvegardes Story Time.
