import data from './questions.js';
export const bank = data;
export const randomInt = (start, end) => end === undefined
  ? Math.floor(Math.random() * start)
  : start + Math.floor(Math.random() * (end - start));
export const secret = () => crypto.getRandomValues(new Uint32Array(4)).join('-');
