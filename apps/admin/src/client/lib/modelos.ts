/**
 * Modelos que más circulan en Chile, por marca (las claves son las de `MARCAS`).
 * No pretende ser completa: el selector suma los modelos ya registrados en el taller
 * y permite escribir cualquier otro.
 */
export const MODELOS_POR_MARCA: Record<string, readonly string[]> = {
  Audi: ['A1', 'A3', 'A4', 'A5', 'A6', 'Q2', 'Q3', 'Q5', 'Q7', 'Q8', 'TT'],
  BMW: ['Serie 1', 'Serie 2', 'Serie 3', 'Serie 4', 'Serie 5', 'X1', 'X2', 'X3', 'X4', 'X5', 'X6'],
  BYD: ['Atto 3', 'Dolphin', 'Dolphin Mini', 'F3', 'Han', 'Seal', 'Song Plus', 'Tang', 'Yuan Plus', 'Shark'],
  Changan: ['Alsvin', 'CS15', 'CS35', 'CS35 Plus', 'CS55', 'CS75', 'Hunter', 'MD201', 'UNI-K', 'UNI-T'],
  Chery: ['Arrizo 5', 'Tiggo 2', 'Tiggo 2 Pro', 'Tiggo 3', 'Tiggo 4', 'Tiggo 7', 'Tiggo 8', 'IQ', 'Fulwin'],
  Chevrolet: [
    'Aveo', 'Captiva', 'Colorado', 'Corsa', 'Cruze', 'D-Max', 'Groove', 'N300', 'N400', 'Onix', 'Prisma',
    'Sail', 'Silverado', 'Spark', 'Spin', 'Tahoe', 'Tracker', 'Trailblazer', 'Montana',
  ],
  'Citroën': ['Berlingo', 'C-Elysée', 'C3', 'C3 Aircross', 'C4', 'C4 Cactus', 'C5 Aircross', 'Jumper', 'Jumpy'],
  DFSK: ['560', '580', 'Glory 500', 'C31', 'C35', 'K01', 'K05'],
  Dodge: ['Durango', 'Journey', 'Ram 700'],
  Fiat: ['500', 'Argo', 'Cronos', 'Ducato', 'Fiorino', 'Mobi', 'Palio', 'Pulse', 'Strada', 'Toro', 'Uno'],
  Ford: [
    'EcoSport', 'Edge', 'Escape', 'Explorer', 'F-150', 'Fiesta', 'Focus', 'Ka', 'Maverick', 'Mustang', 'Ranger',
    'Territory', 'Transit',
  ],
  Geely: ['Azkarra', 'Coolray', 'Emgrand', 'Geometry C', 'GX3 Pro', 'Okavango', 'Tugella'],
  'Great Wall': ['Poer', 'Wingle 5', 'Wingle 7', 'Voleex C30'],
  Haval: ['H2', 'H6', 'Jolion', 'Dargo'],
  Honda: ['Accord', 'City', 'Civic', 'CR-V', 'Fit', 'HR-V', 'Pilot', 'WR-V'],
  Hyundai: [
    'Accent', 'Creta', 'Elantra', 'Grand i10', 'H-1', 'i10', 'i20', 'Kona', 'Palisade', 'Porter', 'Santa Fe',
    'Tucson', 'Venue',
  ],
  JAC: ['JS2', 'JS3', 'JS4', 'J7', 'S2', 'S3', 'T6', 'T8', 'Refine'],
  Jeep: ['Cherokee', 'Compass', 'Gladiator', 'Grand Cherokee', 'Renegade', 'Wrangler'],
  Kia: [
    'Carnival', 'Cerato', 'Frontier', 'Morning', 'Niro', 'Rio', 'Seltos', 'Sonet', 'Sorento', 'Soluto', 'Sportage',
    'Stonic',
  ],
  Lexus: ['ES', 'IS', 'NX', 'RX', 'UX'],
  Mahindra: ['Pik Up', 'Scorpio', 'XUV300', 'XUV500'],
  Maxus: ['Deliver 9', 'G10', 'T60', 'T90', 'V80'],
  Mazda: ['BT-50', 'CX-3', 'CX-30', 'CX-5', 'CX-50', 'CX-9', 'CX-90', 'Mazda 2', 'Mazda 3', 'Mazda 6', 'MX-5'],
  'Mercedes-Benz': ['Clase A', 'Clase C', 'Clase E', 'GLA', 'GLC', 'GLE', 'Sprinter', 'Vito'],
  MG: ['MG3', 'MG5', 'MG6', 'MG ZS', 'MG ZX', 'MG HS', 'MG RX5', 'MG GT', 'MG 4'],
  Mitsubishi: ['ASX', 'Eclipse Cross', 'L200', 'Lancer', 'Montero', 'Montero Sport', 'Outlander', 'Mirage', 'Xpander'],
  Nissan: [
    'Kicks', 'March', 'Murano', 'Navara', 'NP300', 'Pathfinder', 'Qashqai', 'Sentra', 'Terrano', 'Tiida', 'Versa',
    'X-Trail', 'Note',
  ],
  Opel: ['Astra', 'Corsa', 'Crossland', 'Grandland', 'Mokka', 'Combo'],
  Peugeot: ['2008', '208', '3008', '301', '308', '5008', 'Boxer', 'Expert', 'Partner', 'Rifter', 'Landtrek'],
  Ram: ['700', '1000', '1500', '2500'],
  Renault: ['Clio', 'Captur', 'Duster', 'Kangoo', 'Koleos', 'Kwid', 'Logan', 'Oroch', 'Sandero', 'Symbol', 'Alaskan', 'Master'],
  Seat: ['Arona', 'Ateca', 'Ibiza', 'León', 'Tarraco'],
  Skoda: ['Fabia', 'Kamiq', 'Karoq', 'Kodiaq', 'Octavia', 'Rapid', 'Superb'],
  SsangYong: ['Actyon', 'Korando', 'Musso', 'Rexton', 'Tivoli', 'Torres'],
  Subaru: ['Crosstrek', 'Forester', 'Impreza', 'Legacy', 'Outback', 'XV'],
  Suzuki: [
    'Alto', 'Baleno', 'Celerio', 'Ciaz', 'Dzire', 'Ertiga', 'Grand Vitara', 'Ignis', 'Jimny', 'S-Cross', 'S-Presso',
    'Swift', 'Vitara',
  ],
  Toyota: [
    '4Runner', 'Corolla', 'Corolla Cross', 'Fortuner', 'Hiace', 'Hilux', 'Land Cruiser', 'Prado', 'Raize', 'RAV4',
    'Rush', 'Yaris', 'Yaris Cross', 'Yaris Sport',
  ],
  Volkswagen: [
    'Amarok', 'Gol', 'Golf', 'Jetta', 'Nivus', 'Polo', 'Saveiro', 'T-Cross', 'Taos', 'Tiguan', 'Touareg', 'Virtus',
    'Voyage', 'Crafter',
  ],
  Volvo: ['S60', 'XC40', 'XC60', 'XC90', 'EX30'],
};

/** Modelos sugeridos para la marca, sin distinguir mayúsculas. */
export function modelosDeMarca(marca: string): readonly string[] {
  const clave = marca.trim().toLowerCase();
  if (!clave) return [];
  const encontrada = Object.keys(MODELOS_POR_MARCA).find((m) => m.toLowerCase() === clave);
  return encontrada ? MODELOS_POR_MARCA[encontrada]! : [];
}
