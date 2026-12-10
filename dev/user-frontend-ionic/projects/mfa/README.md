# Mfa

Module permettant de gérer l'authentification multi facteurs.

## Configuration du module mfa

### Dans `environment.ts` (`provideMfa`)

- `icon` : (optionnel) Icône affichée à côté du titre de l'écran MFA.
  - `ionIcon` : Nom d'une icône Ionicons.
  - `iconSvgLight` / `iconSvgDark` : Icône SVG pour le thème clair / sombre, utilisée à la place de `ionIcon`.
- `availableFactors` : Liste des méthodes d'authentification proposées dans l'application, dans l'ordre d'affichage.
  - `id` : ("totp" | "push") : Méthode proposée. Sans "totp", les liens d'enrôlement TOTP ne sont pas pris en charge.
  - `icon` : (optionnel) Icône de la méthode, avec les mêmes propriétés que l'icône du module.

Exemple :

```ts
provideMfa({
  availableFactors: [
    {
      id: 'totp',
      icon: {
        iconSvgLight: '<svg ...>',
        iconSvgDark: '<svg ...>',
      },
    },
    {
      id: 'push',
      icon: {
        iconSvgLight: '<svg ...>',
        iconSvgDark: '<svg ...>',
      },
    },
  ],
}),
```

### Dans la configuration multi-tenant (`modulesConfigurations.mfa`)

- `otpManagerUrl` : Adresse du portail OTP-Manager de l'établissement, ouverte dans le navigateur par le bouton « Choisir mes méthodes ». Si elle n'est pas renseignée, le bouton est masqué.
- `otpApiUrl` : Adresse de l'API esup-otp-api de l'établissement, appelée par l'application pour la méthode push (enrôlement, validation des demandes). Les liens, QR codes et notifications push dont l'adresse d'API ne correspond pas à celle-ci sont refusés. Si elle n'est pas renseignée, la méthode push n'est pas disponible.
