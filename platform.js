import {randomBytes, randomInt} from 'node:crypto';
import {readFileSync} from 'node:fs';

export const bank = JSON.parse(readFileSync(new URL('./data/preguntas.json', import.meta.url)));
export const secret = () => randomBytes(24).toString('hex');
export {randomInt};
