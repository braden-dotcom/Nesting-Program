import type { Settings } from './types';

export const DEFAULT_SETTINGS: Settings = {
  look: { theme: 'system', accent: null, side: null, bars: null },
  logo: null,
  company: 'WOI Steel',
  stockFeet: {
    W: [20, 25, 30, 35, 40, 45, 50, 55, 60, 65],
    WT: [20, 30, 40, 50, 60],
    TS: [20, 24, 40, 48],
    PIPE: [21, 42],
    C: [20, 30, 40, 50],
    L: [20, 30, 40],
    ROD: [20],
    BAR: [20],
  },
  kerf: 0,
  trim: 0,
  gradeMap: [
    { from: 'A500-GR.C', to: 'A572/50' },
    { from: 'STUD', to: 'A36' },
    { from: 'TITEN HD', to: 'A36' },
    { from: 'WEDGE_ANC', to: 'A36' },
    { from: 'LAG_BOLT', to: 'A36' },
    { from: 'HILTI HIT HY 200', to: 'A36' },
  ],
  includeShopStuds: false,
  markD: true,
};
