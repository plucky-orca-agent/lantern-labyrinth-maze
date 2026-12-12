// Lantern Labyrinth — shared constants, visual themes, difficulty table.

export const TILE = 56; // world pixels per maze cell
export const PLAYER_RADIUS = 15;
export const PLAYER_SPEED = 215; // px per second
export const DASH_MULTIPLIER = 1.75;
export const SENTRY_RADIUS = 15;

export const SCORE = {
  gem: 100,
  key: 250,
  oil: 25,
  portal: 10,
  clearBase: 500,
  perOilLeft: 4,
  perSecondUnderPar: 6,
};

// Each theme re-skins the sunken archive. The exit gate always stays warm
// gold so it reads against every cool palette.
export const THEMES = [
  {
    name: 'Teal Archive',
    floorA: '#1f4f4c', floorB: '#1a4542', floorLine: '#102e2b',
    wallTop: '#3a8577', wallFace: '#286056', wallEdge: '#6fc3ab', wallDark: '#173d37',
    accent: '#7fe3c3', gem: '#5eead4', fog: '4,18,18',
  },
  {
    name: 'Flooded Stacks',
    floorA: '#1e4266', floorB: '#1a3a5a', floorLine: '#0f2740',
    wallTop: '#39719f', wallFace: '#27557d', wallEdge: '#74a9d6', wallDark: '#173655',
    accent: '#7cc4ff', gem: '#7dd3fc', fog: '3,14,28',
  },
  {
    name: 'Ember Vault',
    floorA: '#52331e', floorB: '#482b18', floorLine: '#301a0c',
    wallTop: '#9a6234', wallFace: '#734622', wallEdge: '#e0a55e', wallDark: '#4a2c14',
    accent: '#ffb26b', gem: '#fda4af', fog: '24,10,3',
  },
  {
    name: 'Violet Deep',
    floorA: '#3a2a5e', floorB: '#332452', floorLine: '#201538',
    wallTop: '#6d52a3', wallFace: '#513c7f', wallEdge: '#ab90dd', wallDark: '#37275c',
    accent: '#c4a6ff', gem: '#f0abfc', fog: '12,5,26',
  },
  {
    name: 'Moss Reliquary',
    floorA: '#354d26', floorB: '#2e4420', floorLine: '#1c2c12',
    wallTop: '#628745', wallFace: '#496632', wallEdge: '#9cc474', wallDark: '#2e451e',
    accent: '#b7e38a', gem: '#a3e635', fog: '8,18,4',
  },
];

export const DIFFICULTIES = {
  story: {
    label: 'Story',
    blurb: 'Wider halls, a generous lantern, sleepy sentries.',
    sizeBonus: -4, sentryBonus: -1, oilDrain: 0.42, lightBonus: 1.1,
    sentrySpeed: 118, pulses: 4,
  },
  standard: {
    label: 'Standard',
    blurb: 'The keeper\u2019s usual shift in the dark.',
    sizeBonus: 0, sentryBonus: 0, oilDrain: 0.62, lightBonus: 0,
    sentrySpeed: 140, pulses: 3,
  },
  nightmare: {
    label: 'Nightmare',
    blurb: 'Vast stacks, thin oil, sentries that mean it.',
    sizeBonus: 4, sentryBonus: 2, oilDrain: 0.88, lightBonus: -0.7,
    sentrySpeed: 162, pulses: 2,
  },
};

export const GOLD = '#ffc94d';
export const GOLD_DEEP = '#e08a1e';

export function themeForLevel(level) {
  return THEMES[(level - 1) % THEMES.length];
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

export function formatTimeTenths(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`;
}
