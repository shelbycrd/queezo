import {api} from '../../js/api.js';

// Personal data export. Downloads go through fetch so a failure can be shown instead of saving an error page.
export const exportSummary = signal => api('/export/summary', {signal});

export function exportFilename(response, fallback) {
  const match = /filename="([A-Za-z0-9._-]+)"/.exec(response.headers.get('Content-Disposition') || '');
  return match ? match[1] : fallback;
}

export async function downloadExport(path, fallbackName) {
  let response;
  try { response = await fetch(`/api/export/${path}`, {credentials: 'same-origin', cache: 'no-store'}); }
  catch { throw new Error('Cannot reach Queezo. Check that the containers are running.'); }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new Error(data?.error?.message || `Export failed (${response.status}).`);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFilename(response, fallbackName);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
