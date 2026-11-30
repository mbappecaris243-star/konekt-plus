# TURN et appels manqués — Konekt+

## Ce que contient cette livraison

- Le navigateur conserve STUN et ajoute les relais TURN retournés par `turn-credentials`. WebRTC sélectionne automatiquement le chemin direct ou relayé (`iceTransportPolicy: all`).
- La base crée un seul événement `missed_call` par identifiant d’appel quand l’appel n’a jamais été accepté. Le fil indique vocal/vidéo, l’heure et permet de rappeler.
- Le relais TURN n’est pas inclus ni hébergé par ce paquet. Il faut un service Coturn compatible REST avec son secret partagé. Sans serveur TURN joignable et correctement ouvert au pare-feu, les appels peuvent encore échouer sur certains réseaux.

## 1. Appliquer la migration

Dans Supabase → SQL Editor, exécuter `supabase/migrations/202611280033_turn_and_missed_calls.sql`. Les migrations antérieures 028 à 032 doivent déjà être appliquées (elles établissent les tables et fonctions de base des appels); ne pas rejouer les anciennes si elles sont déjà installées.

La migration ajoute `call_kind`, le déclencheur idempotent d’appel manqué, l’expiration des appels sans réponse et la publication Realtime de `call_sessions`. Elle programme aussi une tâche `pg_cron` si l’extension est disponible; sinon, l’expiration se fait lors de la prochaine consultation des invitations.

## 2. Déployer la fonction Supabase

Déployer `supabase/functions/turn-credentials/index.ts` en Edge Function appelée exactement `turn-credentials`, avec la vérification JWT activée. Elle utilise le jeton de l’utilisateur connecté et émet des identifiants éphémères Coturn. Elle n’a besoin d’aucune clé service role.

Dans Supabase → Edge Functions → Secrets, choisir **une seule** des deux configurations ci-dessous.

### Parcours fournisseur hébergé (Metered)

Dans le tableau de bord Metered, créer une credential TURN, puis récupérer le nom d’application (`<appname>.metered.live`) et la clé API de cette credential (Get credential → Show API Key). La documentation Metered précise que cette clé est limitée à la credential et permet de récupérer la liste `iceServers`. Ajouter dans Supabase :

```text
METERED_APP_NAME=<nom-de-ton-app-metered, sans .metered.live>
METERED_TURN_API_KEY=<clé API de la credential TURN>
```

La clé est stockée côté Edge Function et n’est pas intégrée au code du navigateur. La fonction récupère les adresses STUN/TURN et les identifiants délivrés par Metered à chaque appel.

### Parcours Coturn auto-hébergé

Si tu as ton propre serveur Coturn compatible REST, ajouter :

```text
TURN_URLS=turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp
TURN_SHARED_SECRET=<même secret fort que static-auth-secret de Coturn>
TURN_TTL_SECONDS=3600
```

Remplacer `turn.example.com` par l’adresse fournie/configurée sur ton serveur. Côté Coturn, activer le mode REST `use-auth-secret`, configurer `static-auth-secret` avec exactement le même secret et définir le realm. Ouvrir le port TURN (3478 UDP/TCP ou 5349 TLS selon les URLs) et la plage de ports relais configurée sur le serveur. Le certificat TLS est nécessaire pour `turns:`. Les identifiants REST sont calculés avec un nom d’utilisateur daté et HMAC-SHA1, selon le mécanisme de Coturn.

`TURN_URLS` accepte plusieurs URLs séparées par des virgules. Les identifiants expirent après la durée choisie (minimum 5 minutes, maximum 24 heures). L’application demande les identifiants à la fonction au lancement de l’appel puis laisse ICE tester le direct et TURN.

Metered peut appliquer des frais selon son offre et le trafic relayé; consulte le tableau de bord et ses conditions avant d’activer les appels en production. Cette livraison n’ouvre aucun compte Metered et ne crée pas la credential à ta place. Twilio ou Cloudflare nécessitent une adaptation spécifique de la fonction; ne colle pas leurs secrets dans le navigateur.

Une configuration statique de secours est possible au build avec `VITE_TURN_URL`, `VITE_TURN_USERNAME` et `VITE_TURN_CREDENTIAL` (ou l’ancien `VITE_TURN_SERVER_URL`). Ces valeurs sont visibles dans le JavaScript public; n’y place pas un secret serveur permanent.

## 3. Déployer les notifications push

Pour les notifications d’appel/message hors page, déployer également `supabase/functions/send-push/index.ts` et garder les secrets VAPID dans Supabase. La fonction TURN ne remplace pas le push. Les push peuvent notifier l’utilisateur lorsque le navigateur/le système accepte les notifications; ils ne maintiennent pas une session WebRTC active lorsque le navigateur ou l’appareil a complètement arrêté le processus. Pour une sonnerie d’appel réellement native et fiable écran verrouillé, il faut une application native avec les services d’appel/push de la plateforme.

## 4. Publier Netlify

Déployer le contenu du ZIP `Konekt-turn-missed-calls-netlify.zip` sur le site Netlify existant. Le ZIP contient le front construit, service worker, configuration publique VAPID et en-têtes de cache. Les secrets TURN ne sont pas dedans.

Les migrations/fonctions Supabase sont centrales : une fois appliquées au projet utilisé par le site, les comptes existants et futurs utilisent les mêmes fonctions. Le ZIP Netlify met à jour le client web; il ne peut pas appliquer la migration ni créer le serveur TURN à ta place.
