import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

export interface ExportTable { key: string; label: string; count: number; csv: boolean }
export interface ExportSummary { schema_version: number; tables: ExportTable[]; also_in_json: string[] }

const SAFE_PATH = /^(data\.json|[a-z-]+\.csv)$/;

/**
 * Downloads one personal export (data.json or <table>.csv) into the app cache and opens the system
 * share sheet: the mobile equivalent of the website's file download. The token travels only in the
 * Authorization header, never in the URL. A failed request shows its message instead of saving it.
 */
export async function shareExport(baseUrl: string, token: string, path: string) {
  if (!SAFE_PATH.test(path)) throw new Error('Unsupported export.');
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device.');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/api/export/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: '*/*' },
      credentials: 'omit',
    });
  } catch {
    throw new Error("Can't reach Queezo. Check your connection and try again.");
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || `Export failed (${response.status}).`);
  }
  const match = /filename="([A-Za-z0-9._-]+)"/.exec(response.headers.get('Content-Disposition') || '');
  const filename = match ? match[1] : `queezo-${path}`;
  const target = new File(Paths.cache, filename);
  if (target.exists) target.delete();
  target.create();
  target.write(await response.text());
  await Sharing.shareAsync(target.uri, {
    mimeType: path.endsWith('.json') ? 'application/json' : 'text/csv',
    dialogTitle: 'Save your Queezo export',
  });
}
