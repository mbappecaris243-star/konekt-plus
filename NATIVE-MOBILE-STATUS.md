# Konekt+ — appels natifs (29 novembre 2026)

## Ce qui est préparé dans le dépôt

- Capacitor 8 partagé entre Android/iOS et le même client Supabase.
- Android : service FCM de données, vérification serveur d'un ticket d'appel avant affichage, notification Android `CallStyle`, actions accepter/refuser et enregistrement d'un compte Telecom auto-géré.
- iOS : enregistrement PushKit VoIP, présentation CallKit immédiate pour chaque push VoIP valide, vérification serveur et fermeture de l'appel système si l'invitation est déjà expirée; pont Capacitor pour remonter jetons/actions à l'application.
- Enregistrement privé des jetons natifs avec distinction `fcm`, `apns`, `apns_voip`.
- `send-push` peut envoyer une invitation d'appel à FCM HTTP v1 et à APNs VoIP. Les jetons invalides sont supprimés. Le fournisseur « accepté » et le contact retour depuis l'appareil sont journalisés séparément dans `native_call_delivery_events`.
- Les boutons accepter/refuser réutilisent le RPC authentifié `respond_call_invite`; l'audio/vidéo continue à utiliser le WebRTC existant.

La PWA web reste séparée. Aucune publication Netlify ou Supabase n'a été effectuée depuis cette session. Ces changements source ne touchent pas la version web actuellement publiée tant qu'elle n'est pas redéployée.

## À exécuter dans Supabase avant de tester

1. Appliquer `supabase/migrations/202611290037_native_call_push.sql` au même projet que le site.
2. Déployer `supabase/functions/send-push` et `supabase/functions/native-call-status`. La configuration `supabase/config.toml` désactive la vérification JWT uniquement pour `native-call-status`, protégé par un ticket HMAC limité à un appel, un destinataire et 90 secondes.
3. Ajouter ces secrets côté Edge Functions, jamais dans le code client :
   - `NATIVE_CALL_TICKET_SECRET` : chaîne aléatoire longue (au moins 32 octets).
   - `FIREBASE_SERVICE_ACCOUNT_JSON` : JSON du compte de service Firebase ayant le rôle nécessaire pour envoyer via FCM HTTP v1.
   - `APNS_AUTH_KEY_P8`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID=com.konekt.plus`, `APNS_ENV=development` pour tests de développement ou `production` pour App Store/TestFlight.
4. Garder les secrets Web Push `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` séparés et appariés. Une erreur VAPID web ne bloque plus l'envoi natif.

`native_call_delivery_events` contient des empreintes de jetons/tickets, jamais les jetons bruts. La table est inaccessible aux rôles clients. Elle permet de voir `provider_accepted`, `provider_rejected`, `device_received` et `call_ui_shown`; un retour d'un appareil est une meilleure preuve qu'une réponse fournisseur, mais ne prouve pas que le téléphone a physiquement sonné au volume audible.

## Android — configuration nécessaire

- Dans Firebase Console, créer/choisir le projet, ajouter une application Android à l'identifiant `com.konekt.plus`, puis placer son `google-services.json` dans `android/app/` (le fichier est ignoré par Git).
- Activer Firebase Cloud Messaging et créer un compte de service pour l'envoi serveur. Garder la clé JSON uniquement dans Supabase Secrets comme ci-dessus.
- Android Studio, JDK 21 et Android SDK doivent être installés pour compiler. Le téléphone doit avoir Google Play services pour recevoir FCM. L'autorisation Android 13+ de notifications doit être accordée; Android 14+ peut aussi soumettre l'affichage plein écran à une autorisation système. L'utilisateur doit activer les notifications d'appel et, selon le fabricant, exclure Konekt+ de l'optimisation batterie.
- Une action système issue de Telecom/CallStyle ouvre Konekt+, puis l'application répond à l'invitation avec le compte utilisateur enregistré. Une acceptation d'appel ne peut pas démarrer le WebRTC tant que le contexte authentifié/app n'est pas réveillé et la connexion réseau rétablie.

Commandes, depuis la racine du projet :

```powershell
pnpm install
pnpm build
pnpm cap:sync
cd android
.\gradlew.bat assembleDebug
```

Installer l'APK `android/app/build/outputs/apk/debug/app-debug.apk` sur un appareil Android physique avec ADB ou Android Studio. Le build APK n'a pas été réalisé ici car JDK/SDK Android ne sont pas disponibles dans l'environnement actuel.

## iOS — configuration nécessaire

- Apple Developer doit avoir l'identifiant d'app `com.konekt.plus`, la capacité Push Notifications activée et le mode d'arrière-plan VoIP/Remote notifications configuré dans le provisioning profile.
- Créer une APNs Auth Key `.p8`, relever Key ID et Team ID, puis renseigner les secrets Supabase. La clé `.p8` n'est pas à mettre dans le dépôt.
- Compiler et signer `ios/App/App.xcodeproj` sur macOS avec Xcode, puis installer sur un iPhone réel. Ce poste Windows n'a pas Xcode et ne peut ni signer ni vérifier PushKit/CallKit.
- Apple exige que PushKit soit réservé aux véritables appels VoIP et que chaque push soit reporté à CallKit immédiatement. Un appel présenté est ensuite invalidé par Supabase s'il a été annulé/expiré entre-temps.

## Authentification et limites actuelles

- Firebase CLI 15.37.0 est disponible via `pnpm dlx firebase-tools@15.37.0`. La vérification a retourné **aucun compte autorisé**. Aucune configuration Firebase n'a donc pu être faite au nom du propriétaire. Connexion humaine nécessaire avec `pnpm dlx firebase-tools@15.37.0 login`, puis ajouter le projet/app Firebase.
- Aucun `google-services.json`, compte de service Firebase ou identifiant Apple/APNs n'est présent.
- Aucun JDK, Android SDK/ADB ou Xcode n'est disponible ici : compilation native et tests physiques impossibles pour le moment.
- Le Control Center existant n'a pas de vue de diagnostic native identifiée dans ce dépôt. Les événements sont prêts dans la table privée; l'interface admin pour les consulter reste à intégrer.
- La couche native est préparée, mais il reste à vérifier/compiler le Kotlin/Swift sur outils officiels, configurer les fournisseurs, puis tester deux téléphones physiques dans les états verrouillé, arrière-plan et Doze. **Les appels écran verrouillé ne sont donc pas déclarés fonctionnels.**

## Validation matérielle à effectuer avant annonce

Tester Android↔Android, iOS↔iOS, Android↔iOS et web↔mobile avec verrouillage pendant plusieurs minutes, app minimisée/fermée normalement, Wi-Fi/données mobiles, permissions refusées, mode silencieux, Ne pas déranger et mode économie d'énergie. Vérifier également annulation avant réception et acceptation sur un autre appareil. Forcer l'arrêt Android bloque FCM jusqu'au redémarrage manuel; iOS ne garantit pas la livraison sous toutes les conditions réseau/énergie. Ces restrictions système ne peuvent pas être contournées.
