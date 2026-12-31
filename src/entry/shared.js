import { createNamer } from '../namer.js';
import { loadModel } from '../model.js';
import MODEL from '../model.bin';
import policy from '../policy.json';
export const make = (onChange, plain = false) => createNamer({ model: loadModel(new Uint8Array(MODEL).buffer, plain), policy, onChange });
