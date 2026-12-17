export {qrcode} from './qr.js';

export const portable = false;
export const loadCatalog = async () => (await fetch('/catalog')).json();

export async function api(data) {
  const response = await fetch('/api', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data), signal: AbortSignal.timeout(8000)
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), {status: response.status});
  return result;
}

