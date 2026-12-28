import { readFileSync } from 'node:fs';
import { parseApiOrigin } from './api-origin.cjs';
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
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();
  const variant = process.env.APP_VARIANT;
  if (variant === 'preview' || variant === 'production') {
    parseApiOrigin(process.env.EXPO_PUBLIC_API_URL, false);
  }
  if (domain && (domain.length > 253 || !/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(domain))) {
    throw new Error('QUEEZO_LINK_DOMAIN must be a DNS hostname without a scheme or port.');
  }
  if (projectId && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(projectId)) {
    throw new Error('EAS_PROJECT_ID must be the project UUID.');
  }
  if (googleServicesFile) {
    const applicationId = config.android?.package;
    let fcm: { client?: Array<{ client_info?: { android_client_info?: { package_name?: string } } }> };
    try {
      fcm = JSON.parse(readFileSync(googleServicesFile, 'utf8'));
    } catch {
      throw new Error('GOOGLE_SERVICES_JSON must point to a readable Firebase config file.');
    }
    if (!Array.isArray(fcm?.client) || !fcm.client.some((client) =>
      client?.client_info?.android_client_info?.package_name === applicationId)) {
      throw new Error('The Firebase config must contain the Queezo Android package.');
    }
  }
  const paths = ['/shared/', '/u/', '/rooms/'];
  return {
    ...(config as ExpoConfig),
    ios: {
      ...config.ios,
      ...(domain ? { associatedDomains: [`applinks:${domain}`] } : {}),
    },
    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      ...(domain ? {
        intentFilters: [{
          action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
          data: paths.map((pathPrefix) => ({ scheme: 'https', host: domain, pathPrefix })),
        }],
      } : {}),
    },
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { projectId } } : {}),
    },
  };
};
