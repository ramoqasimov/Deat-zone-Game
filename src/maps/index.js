import parking from './parking.js';
import graveyard from './graveyard.js';
import hospital from './hospital.js';

export const MAPS = [parking, graveyard, hospital];
export const MAP_IDS = MAPS.map((m) => m.id);

export function getMap(id) {
  return MAPS.find((m) => m.id === id) || MAPS[0];
}
