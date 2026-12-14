const base = "/textures/sanctuary/materials/Marble021_4K-JPG";
const maps = ["Color", "Roughness", "Displacement"];

export const fullMaps = maps.map(kind => `${base}_${kind}-q98.webp`);
export const compactMaps = maps.map(kind => `${base}_${kind}-2k.webp`);
