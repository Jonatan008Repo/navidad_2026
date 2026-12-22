import {catalog, createService, emojis} from './game.js';

export const portable = true;
export const qrcode = null;
export const loadCatalog = async () => ({catalog, emojis, addresses:[]});
const service = createService();
export const api = async data => {
  if (data.action === 'create' && data.online) throw new Error('Solo se puede jugar en una pantalla.');
  return service.request(data);
};
