import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Environment-specific additions on top of app.json. Nothing here is assumed: each block is added only when
 * its variable is set, so builds without a production domain or EAS project stay valid.
 *
 * QUEEZO_LINK_DOMAIN  e.g. queezo.example.edu — adds iOS Associated Domains (applinks:) and Android App Links
 *                     (autoVerify intent filters) for /shared/, /u/ and /rooms/. The domain must also serve
 *                     /.well-known/apple-app-site-association and /.well-known/assetlinks.json; see
 *                     docs/mobile/NATIVE_SETUP.md. Verification is not complete until tested on devices.
 * EAS_PROJECT_ID      the EAS project UUID — needed for Expo push tokens (room invitation pushes).
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const domain = process.env.QUEEZO_LINK_DOMAIN?.trim().toLowerCase();
  const projectId = process.env.EAS_PROJECT_ID?.trim();
  const validDomain = domain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : undefined;
  const paths = ['/shared/', '/u/', '/rooms/'];
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      ...(validDomain ? { associatedDomains: [`applinks:${validDomain}`] } : {}),
    },
    android: {
      ...config.android,
      ...(validDomain ? {
        intentFilters: [{
          action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
          data: paths.map((pathPrefix) => ({ scheme: 'https', host: validDomain, pathPrefix })),
        }],
      } : {}),
    },
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};
