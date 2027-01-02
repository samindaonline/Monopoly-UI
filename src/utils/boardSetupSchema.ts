import {
  COLOR_GROUP_META,
  DEFAULT_CHANCE_CARDS,
  DEFAULT_COMMUNITY_CHEST_CARDS,
  MONOPOLY_GLOBAL_SPACES,
  getDefaultTaxAmount,
  resolveSpaceDeed,
} from '../config/monopolyBoardConfig';
import {
  DEFAULT_MORTGAGE_DEFAULT_ROUNDS,
  type BoardCard,
  type BoardCardParams,
  type BoardSpaceConfig,
  type BoardSpaceOverride,
  type BoardSpaceType,
  type CardActionType,
  type CardDeckType,
  type RoomSettings,
} from '../types/monopoly';
import {
  VALID_CARD_ACTION_TYPES,
  formatCardActionSummary,
  getCardCategoryForAction,
  sanitizeCardParams,
} from './cardActionEngine';
import { getJailBailFine, getMortgageDefaultRounds } from './format';

export const BOARD_SETUP_SCHEMA_VERSION = '1.0.0';
export const DEFAULT_BOARD_NAME = 'MONOPOLY';
export const DEFAULT_BOARD_EDITION = 'Global Edition';
export const DEFAULT_NEWSPAPER_NAME = 'The Mono Chronicle';
export const DEFAULT_THEME_NAME = 'Global Edition';
export const DEFAULT_CURRENCY_CODE = 'LKR';
export const DEFAULT_CHANCE_DECK_NAME = 'Chance';
export const DEFAULT_CHEST_DECK_NAME = 'Community Chest';
export const DEFAULT_DEV_UNIT_SINGULAR = 'House';
export const DEFAULT_DEV_UNIT_PLURAL = 'Houses';
export const DEFAULT_DEV_MAJOR_SINGULAR = 'Hotel';
export const DEFAULT_DEV_MAJOR_PLURAL = 'Hotels';
export const DEFAULT_BOARD_ACCENT_COLOR = '#E11D48';
export const DEFAULT_BOARD_SURFACE_COLOR = '#F8FAFC';

export const VALID_TILE_ICONS = [
  // Places & Nature
  'city',
  'building',
  'landmark',
  'beach',
  'park',
  'mountain',
  'island',
  'forest',
  'lake',
  'castle',
  'tower',
  'palace',
  'temple',
  'stadium',
  'mall',
  'market',
  'museum',
  'university',
  'hospital',
  'factory',
  'farm',
  'space',
  'planet',
  // Transport & Travel
  'airport',
  'railway',
  'train',
  'port',
  'ship',
  'bridge',
  'highway',
  'rocket',
  'bus',
  'subway',
  // Utilities & Tech
  'electric',
  'zap',
  'water',
  'droplet',
  'utility',
  'wifi',
  'server',
  'solar',
  'factory_power',
  'fuel',
  // Special & Corners
  'tax',
  'chance',
  'chest',
  'go',
  'jail',
  'go_to_jail',
  'free_parking',
  'bank',
  'diamond',
  'crown',
  'shield',
  'star',
] as const;

export type TileIconName = (typeof VALID_TILE_ICONS)[number];

export interface BoardThemePreset {
  id: string;
  label: string;
  accentColor: string;
  surfaceColor: string;
}

export const BOARD_THEME_PRESETS: readonly BoardThemePreset[] = [
  { id: 'classic-slate', label: 'Classic Slate', accentColor: '#E11D48', surfaceColor: '#F8FAFC' },
  { id: 'emerald-felt', label: 'Emerald Felt', accentColor: '#059669', surfaceColor: '#ECFDF5' },
  { id: 'royal-ocean', label: 'Royal Ocean', accentColor: '#2563EB', surfaceColor: '#EFF6FF' },
  { id: 'ceylon-gold', label: 'Ceylon Gold', accentColor: '#D97706', surfaceColor: '#FFFBEB' },
  { id: 'vintage-linen', label: 'Vintage Linen', accentColor: '#B91C1C', surfaceColor: '#F7F3EA' },
  { id: 'midnight-indigo', label: 'Midnight Indigo', accentColor: '#4F46E5', surfaceColor: '#EEF2FF' },
] as const;

export type BoardSetupTileType =
  | 'property'
  | 'airport'
  | 'utility'
  | 'tax'
  | 'chance'
  | 'community_chest'
  | 'go'
  | 'jail'
  | 'free_parking'
  | 'go_to_jail';

export const VALID_BOARD_SETUP_TILE_TYPES: readonly BoardSetupTileType[] = [
  'property',
  'airport',
  'utility',
  'tax',
  'chance',
  'community_chest',
  'go',
  'jail',
  'free_parking',
  'go_to_jail',
] as const;

export interface BoardSetupMeta {
  boardName: string;
  edition: string;
  newspaperName: string;
  themeName: string;
  currencySymbol: string;
  currencyCode: string;
  goSalary: number;
  version: string;
  accentColor?: string;
  surfaceColor?: string;
  chanceDeckName?: string;
  communityChestDeckName?: string;
  developmentUnitSingular?: string;
  developmentUnitPlural?: string;
  developmentMajorSingular?: string;
  developmentMajorPlural?: string;
}

export interface BoardSetupTile {
  index: number;
  type: BoardSetupTileType;
  name: string;
  groupName?: string;
  icon?: string;
  colorGroup?: string;
  price?: number;
  mortgageValue?: number;
  houseCost?: number;
  rent?: number[];
  taxAmount?: number;
}

export interface BoardSetupCard {
  id: string;
  deck: CardDeckType;
  title: string;
  description: string;
  actionType: CardActionType;
  params: BoardCardParams;
}

export interface BoardSetupRuleSettings {
  mortgageDefaultRounds?: number;
  jailBailFine?: number;
  startingCash?: number;
  passGoAmount?: number;
}

export interface BoardSetupJson {
  meta: BoardSetupMeta;
  tiles: BoardSetupTile[];
  chanceCards: BoardSetupCard[];
  communityChestCards: BoardSetupCard[];
  settings?: BoardSetupRuleSettings;
}

export interface BoardSetupSummary {
  boardName: string;
  edition: string;
  newspaperName: string;
  themeName: string;
  currencySymbol: string;
  currencyCode: string;
  goSalary: number;
  accentColor?: string;
  surfaceColor?: string;
  chanceDeckName?: string;
  communityChestDeckName?: string;
  developmentUnitSingular?: string;
  developmentUnitPlural?: string;
  developmentMajorSingular?: string;
  developmentMajorPlural?: string;
  tileCount: number;
  propertyCount: number;
  chanceCount: number;
  communityChestCount: number;
  hasRuleOverrides: boolean;
  mortgageDefaultRounds?: number;
}

export type BoardSetupValidationResult =
  | { valid: true; data: BoardSetupJson; summary: BoardSetupSummary }
  | { valid: false; errors: string[] };

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
const TILE_ICON_RE = /^[a-z0-9_]{1,32}$/;
const MAX_MONEY_VALUE = 10_000_000;
const MAX_VALIDATION_ERRORS = 12;

export function mapSpaceTypeToSchemaType(type: BoardSpaceType): BoardSetupTileType {
  switch (type) {
    case 'corner_go':
      return 'go';
    case 'corner_jail':
      return 'jail';
    case 'corner_free_parking':
      return 'free_parking';
    case 'corner_go_to_jail':
      return 'go_to_jail';
    case 'railroad':
      return 'airport';
    case 'utility':
      return 'utility';
    case 'tax':
      return 'tax';
    case 'chance':
      return 'chance';
    case 'community_chest':
      return 'community_chest';
    case 'property':
    default:
      return 'property';
  }
}

export function slugifyThemeName(name: string): string {
  const cleaned = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 40) || 'custom';
}

function toExportCard(card: BoardCard): BoardSetupCard {
  const actionType = VALID_CARD_ACTION_TYPES.includes(card.actionType ?? 'none')
    ? (card.actionType ?? 'none')
    : 'none';
  return {
    id: card.id,
    deck: card.deck,
    title: card.title,
    description: card.description,
    actionType,
    params: sanitizeCardParams(actionType, card.params),
  };
}

export function exportBoardSetupJson(params: {
  settings: RoomSettings;
  spaceOverrides: Record<number, BoardSpaceOverride>;
  customCards: BoardCard[];
}): BoardSetupJson {
  const { settings, spaceOverrides, customCards } = params;
  const currencySymbol = (settings.currencySymbol || '$').slice(0, 4);
  const currencyCode = (settings.currencyCode?.trim() || currencySymbol || DEFAULT_CURRENCY_CODE)
    .toUpperCase()
    .slice(0, 8);
  const boardName = (settings.boardName?.trim() || DEFAULT_BOARD_NAME).slice(0, 32);
  const edition = (
    settings.edition?.trim() ||
    settings.themeName?.trim() ||
    DEFAULT_BOARD_EDITION
  ).slice(0, 36);
  const newspaperName = (settings.newspaperName?.trim() || DEFAULT_NEWSPAPER_NAME).slice(0, 48);
  const themeName = (settings.themeName?.trim() || edition || DEFAULT_THEME_NAME).slice(0, 48);
  const accentColor =
    settings.boardAccentColor && HEX_COLOR_RE.test(settings.boardAccentColor)
      ? settings.boardAccentColor.toUpperCase()
      : DEFAULT_BOARD_ACCENT_COLOR;
  const surfaceColor =
    settings.boardSurfaceColor && HEX_COLOR_RE.test(settings.boardSurfaceColor)
      ? settings.boardSurfaceColor.toUpperCase()
      : DEFAULT_BOARD_SURFACE_COLOR;
  const chanceDeckName = (settings.chanceDeckName?.trim() || DEFAULT_CHANCE_DECK_NAME).slice(0, 40);
  const communityChestDeckName = (
    settings.communityChestDeckName?.trim() || DEFAULT_CHEST_DECK_NAME
  ).slice(0, 40);
  const developmentUnitSingular = (
    settings.developmentUnitSingular?.trim() || DEFAULT_DEV_UNIT_SINGULAR
  ).slice(0, 24);
  const developmentUnitPlural = (
    settings.developmentUnitPlural?.trim() || DEFAULT_DEV_UNIT_PLURAL
  ).slice(0, 24);
  const developmentMajorSingular = (
    settings.developmentMajorSingular?.trim() || DEFAULT_DEV_MAJOR_SINGULAR
  ).slice(0, 24);
  const developmentMajorPlural = (
    settings.developmentMajorPlural?.trim() || DEFAULT_DEV_MAJOR_PLURAL
  ).slice(0, 24);
  const goSalary = Math.max(0, Math.min(100_000, Math.round(settings.passGoAmount ?? 2000)));

  const tiles: BoardSetupTile[] = MONOPOLY_GLOBAL_SPACES.map((space) => {
    const ov = spaceOverrides[space.index];
    const schemaType = mapSpaceTypeToSchemaType(space.type);
    const deed = resolveSpaceDeed(space, ov);
    const name = (ov?.configStatus === 'configured' && ov.name?.trim()) || space.name;
    const icon = ov?.icon?.trim() || space.icon || undefined;

    if (deed) {
      const hex =
        ov?.colorHex && HEX_COLOR_RE.test(ov.colorHex)
          ? ov.colorHex.toUpperCase()
          : COLOR_GROUP_META[deed.colorGroup].hex.toUpperCase();
      const groupName =
        ov?.groupName?.trim() || COLOR_GROUP_META[deed.colorGroup].label;
      return {
        index: space.index,
        type: schemaType,
        name,
        groupName,
        ...(icon ? { icon } : {}),
        colorGroup: hex,
        price: deed.purchasePrice,
        mortgageValue: deed.mortgageValue,
        houseCost: deed.houseCost,
        rent: [
          deed.baseRent,
          deed.rent1House,
          deed.rent2Houses,
          deed.rent3Houses,
          deed.rent4Houses,
          deed.rentHotel,
        ],
      };
    }

    if (schemaType === 'tax') {
      const taxAmount =
        typeof ov?.taxAmount === 'number' && Number.isFinite(ov.taxAmount)
          ? Math.max(0, Math.round(ov.taxAmount))
          : getDefaultTaxAmount(space.index);
      return {
        index: space.index,
        type: 'tax',
        name,
        ...(icon ? { icon } : {}),
        taxAmount,
      };
    }

    return {
      index: space.index,
      type: schemaType,
      name,
      ...(icon ? { icon } : {}),
    };
  });

  const activeChance = customCards.filter((c) => c.deck === 'chance');
  const activeChest = customCards.filter((c) => c.deck === 'community_chest');

  return {
    meta: {
      boardName,
      edition,
      newspaperName,
      themeName,
      currencySymbol,
      currencyCode,
      goSalary,
      version: BOARD_SETUP_SCHEMA_VERSION,
      accentColor,
      surfaceColor,
      chanceDeckName,
      communityChestDeckName,
      developmentUnitSingular,
      developmentUnitPlural,
      developmentMajorSingular,
      developmentMajorPlural,
    },
    tiles,
    chanceCards: (activeChance.length > 0 ? activeChance : DEFAULT_CHANCE_CARDS).map(toExportCard),
    communityChestCards: (
      activeChest.length > 0 ? activeChest : DEFAULT_COMMUNITY_CHEST_CARDS
    ).map(toExportCard),
    settings: {
      mortgageDefaultRounds: getMortgageDefaultRounds(settings),
      jailBailFine: getJailBailFine(settings),
      startingCash: Math.max(0, Math.min(1_000_000, Math.round(settings.startingCash ?? 15000))),
      passGoAmount: goSalary,
    },
  };
}

export function buildAiThemeGeneratorPrompt(currencyHint = '$', currencyCode = 'USD'): string {
  const placesIcons =
    'city, building, landmark, beach, park, mountain, island, forest, lake, castle, tower, palace, temple, stadium, mall, market, museum, university, hospital, factory, farm, space, planet';
  const transportIcons =
    'airport, railway, train, port, ship, bridge, highway, rocket, bus, subway';
  const utilityIcons =
    'electric, zap, water, droplet, utility, wifi, server, solar, factory_power, fuel';
  const specialIcons =
    'tax, chance, chest, go, jail, go_to_jail, free_parking, bank, diamond, crown, shield, star';
  const cardActions = VALID_CARD_ACTION_TYPES.join(', ');

  return [
    'You are generating a valid JSON board setup theme for **Monivo by Lazarus** (a Monopoly-style banking & board web app).',
    'Output **ONLY** a single valid JSON object (no markdown commentary outside the code block, no // comments, no emojis anywhere in names/icons).',
    '',
    '### Theme Brief',
    '[DESCRIBE YOUR THEME HERE]',
    '(Examples: "Sri Lankan Heritage Tour in Sinhala", "Deep Space Colony in English", "Medieval Kingdoms", "Cyberpunk Neo-Tokyo")',
    '',
    '### Required Top-Level JSON Schema',
    '{',
    '  "meta": {',
    '    "boardName": "1-32 chars main center title",',
    '    "edition": "1-36 chars edition subtitle",',
    '    "newspaperName": "1-48 chars custom in-game newspaper masthead",',
    '    "themeName": "1-48 chars theme label",',
    `    "currencySymbol": "${currencyHint}",`,
    `    "currencyCode": "${currencyCode}",`,
    '    "goSalary": 2000,',
    `    "version": "${BOARD_SETUP_SCHEMA_VERSION}",`,
    '    "accentColor": "#RRGGBB",',
    '    "surfaceColor": "#RRGGBB",',
    '    "chanceDeckName": "1-40 chars custom name for Chance deck",',
    '    "communityChestDeckName": "1-40 chars custom name for Community Chest deck",',
    '    "developmentUnitSingular": "1-24 chars (default House; e.g. Outpost, Village)",',
    '    "developmentUnitPlural": "1-24 chars (default Houses; e.g. Outposts, Villages)",',
    '    "developmentMajorSingular": "1-24 chars (default Hotel; e.g. Citadel, Castle)",',
    '    "developmentMajorPlural": "1-24 chars (default Hotels; e.g. Citadels, Castles)"',
    '  },',
    '  "tiles": [ /* EXACTLY 40 tiles with unique integer index 0..39 */ ],',
    '  "chanceCards": [ /* 16 cards with deck: "chance" */ ],',
    '  "communityChestCards": [ /* 16 cards with deck: "community_chest" */ ],',
    '  "settings": {',
    '    "mortgageDefaultRounds": 6,',
    '    "jailBailFine": 500,',
    '    "startingCash": 15000,',
    '    "passGoAmount": 2000',
    '  }',
    '}',
    '',
    '### Exact 40-Tile Board Positions',
    '- Corners: index 0="go", 10="jail", 20="free_parking", 30="go_to_jail"',
    '- Chance: index 7, 22, 36 (type="chance")',
    '- Community Chest: index 2, 17, 33 (type="community_chest")',
    '- Tax: index 4, 38 (type="tax", include integer "taxAmount")',
    '- Transport (4): index 5, 15, 25, 35 (type="airport", include price, mortgageValue, colorGroup "#334155", rent array of 6)',
    '- Utilities (2): index 12, 28 (type="utility", include price, mortgageValue, colorGroup "#0D9488", rent array of 6)',
    '- Properties (22, type="property", include "groupName", "colorGroup" hex #RRGGBB, "price", "mortgageValue", "houseCost", and 6-item "rent": [base, 1Unit, 2Units, 3Units, 4Units, major]):',
    '  1,3 (Group 1) | 6,8,9 (Group 2) | 11,13,14 (Group 3) | 16,18,19 (Group 4) | 21,23,24 (Group 5) | 26,27,29 (Group 6) | 31,32,34 (Group 7) | 37,39 (Group 8)',
    '',
    '### Available Built-In Vector SVG Tile Icons (NO emojis)',
    `- Places & Nature: ${placesIcons}`,
    `- Transport & Travel: ${transportIcons}`,
    `- Utilities & Tech: ${utilityIcons}`,
    `- Special & Corners: ${specialIcons}`,
    '',
    '### Cards Schema (16 Chance + 16 Community Chest, ALL card "id" values must be globally unique across both decks!)',
    'Each card: { "id": "chance_01", "deck": "chance", "title": "...", "description": "...", "actionType": "...", "params": {} }',
    `- Valid actionTypes: ${cardActions}`,
    '- Params examples: move_to_tile -> {"targetTileId":"space_00_go","passGoBonus":true}, move_relative -> {"steps":-3}, collect_from_bank / pay_to_bank / collect_from_all_players / pay_all_players -> {"amount":1000}, repairs -> {"houseCost":250,"hotelCost":1000}, go_to_jail / get_out_of_jail_free / none -> {}',
    '- Standard space IDs for targetTileId: "space_00_go", "space_10_jail", "space_25_hong_kong_airport", or "nearest_airport" / "nearest_utility".',
    '',
    'Double-check before responding: exactly 40 tiles (indices 0-39 unique), valid #RRGGBB hex colors, positive balanced economy matching startingCash/goSalary, unique card IDs across all 32 cards, and strictly valid JSON.',
  ].join('\n');
}

export interface BoardSetupTemplateJson extends BoardSetupJson {
  _comments: {
    note: string;
    aiThemeGeneratorPrompt: string;
    availableTileIcons: {
      placesAndNature: string[];
      transportAndTravel: string[];
      utilitiesAndTech: string[];
      specialAndCorners: string[];
      allSupported: string[];
    };
    iconFallback: string;
    tileFields: Record<string, string>;
    metaFields: Record<string, string>;
    cardActionTypes: string[];
  };
}

export function buildTemplateBoardSetupJson(params?: {
  currencySymbol?: string;
  currencyCode?: string;
}): BoardSetupTemplateJson {
  const currencySymbol = (params?.currencySymbol || '$').slice(0, 4);
  const currencyCode = (params?.currencyCode || 'USD').toUpperCase().slice(0, 8);
  const base = exportBoardSetupJson({
    settings: {
      name: DEFAULT_THEME_NAME,
      themeName: DEFAULT_THEME_NAME,
      boardName: DEFAULT_BOARD_NAME,
      edition: DEFAULT_BOARD_EDITION,
      newspaperName: DEFAULT_NEWSPAPER_NAME,
      boardAccentColor: DEFAULT_BOARD_ACCENT_COLOR,
      boardSurfaceColor: DEFAULT_BOARD_SURFACE_COLOR,
      chanceDeckName: DEFAULT_CHANCE_DECK_NAME,
      communityChestDeckName: DEFAULT_CHEST_DECK_NAME,
      developmentUnitSingular: DEFAULT_DEV_UNIT_SINGULAR,
      developmentUnitPlural: DEFAULT_DEV_UNIT_PLURAL,
      developmentMajorSingular: DEFAULT_DEV_MAJOR_SINGULAR,
      developmentMajorPlural: DEFAULT_DEV_MAJOR_PLURAL,
      currencySymbol,
      currencyCode,
      startingCash: 15000,
      passGoAmount: 2000,
      jailBailFine: 500,
      mortgageDefaultRounds: DEFAULT_MORTGAGE_DEFAULT_ROUNDS,
      unlimitedBank: true,
    },
    spaceOverrides: {},
    customCards: [],
  });

  return {
    _comments: {
      note: 'Standard JSON does not support // comments. These _comments notes are safe to keep and are automatically ignored when importing.',
      aiThemeGeneratorPrompt: buildAiThemeGeneratorPrompt(currencySymbol, currencyCode),
      availableTileIcons: {
        placesAndNature: [
          'city', 'building', 'landmark', 'beach', 'park', 'mountain', 'island', 'forest', 'lake',
          'castle', 'tower', 'palace', 'temple', 'stadium', 'mall', 'market', 'museum', 'university',
          'hospital', 'factory', 'farm', 'space', 'planet',
        ],
        transportAndTravel: [
          'airport', 'railway', 'train', 'port', 'ship', 'bridge', 'highway', 'rocket', 'bus', 'subway',
        ],
        utilitiesAndTech: [
          'electric', 'zap', 'water', 'droplet', 'utility', 'wifi', 'server', 'solar', 'factory_power', 'fuel',
        ],
        specialAndCorners: [
          'tax', 'chance', 'chest', 'go', 'jail', 'go_to_jail', 'free_parking', 'bank', 'diamond', 'crown', 'shield', 'star',
        ],
        allSupported: [...VALID_TILE_ICONS],
      },
      iconFallback:
        'Set optional "icon" on any tile using one of the names above. If omitted or unrecognized, the board automatically falls back to the default inline vector icon for that tile "type".',
      tileFields: {
        groupName: 'Optional 1–40 char category/region label shown on Title Deeds (e.g. "East Asia", "Beachfront", "Railways").',
        icon: 'Optional built-in vector SVG icon name from availableTileIcons above (no emojis).',
        colorGroup: 'Hex color (#RRGGBB) for property header bars.',
        rent: 'Array of 6 numbers: [baseRent, 1Unit, 2Units, 3Units, 4Units, major] (e.g. 1–4 Houses & Hotel, or custom dev labels).',
      },
      metaFields: {
        boardName: 'Main title shown in the center of the board (1–32 chars).',
        edition: 'Edition subtitle shown below the board title (1–36 chars).',
        newspaperName: 'Custom masthead name for the in-game newspaper (1–48 chars).',
        chanceDeckName: 'Optional custom display name for the Chance card deck (1–40 chars).',
        communityChestDeckName:
          'Optional custom display name for the Community Chest card deck (1–40 chars).',
        developmentUnitSingular:
          'Optional singular label for minor property upgrades (1–24 chars, default: "House", e.g., "Outpost", "Village").',
        developmentUnitPlural:
          'Optional plural label for minor property upgrades (1–24 chars, default: "Houses", e.g., "Outposts", "Villages").',
        developmentMajorSingular:
          'Optional singular label for major property upgrade (1–24 chars, default: "Hotel", e.g., "Citadel", "Castle").',
        developmentMajorPlural:
          'Optional plural label for major property upgrades (1–24 chars, default: "Hotels", e.g., "Citadels", "Castles").',
        accentColor: 'Hex color (#RRGGBB) for the board center accent bar.',
        surfaceColor: 'Hex color (#RRGGBB) for the board center tint.',
      },
      cardActionTypes: [...VALID_CARD_ACTION_TYPES],
    },
    ...base,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeFinite(value: unknown, max = MAX_MONEY_VALUE): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max;
}

export function validateBoardSetupJson(raw: unknown): BoardSetupValidationResult {
  const errors: string[] = [];
  const pushErr = (msg: string) => {
    if (errors.length < MAX_VALIDATION_ERRORS) {
      errors.push(msg);
    }
  };

  if (!isPlainObject(raw)) {
    return {
      valid: false,
      errors: ['Root JSON value must be an object containing tiles, chanceCards, and communityChestCards.'],
    };
  }

  for (const requiredKey of ['tiles', 'chanceCards', 'communityChestCards'] as const) {
    if (!(requiredKey in raw)) {
      pushErr(`Missing required top-level key "${requiredKey}".`);
    }
  }
  if (!Array.isArray(raw.tiles)) {
    pushErr('"tiles" must be an array of 40 board tiles.');
  }
  if (!Array.isArray(raw.chanceCards)) {
    pushErr('"chanceCards" must be an array of card objects.');
  }
  if (!Array.isArray(raw.communityChestCards)) {
    pushErr('"communityChestCards" must be an array of card objects.');
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  // Meta validation (optional object; defaults applied cleanly)
  const rawMeta = isPlainObject(raw.meta) ? raw.meta : {};
  if ('meta' in raw && !isPlainObject(raw.meta)) {
    pushErr('"meta" must be an object if provided.');
  }

  const rawThemeName =
    typeof rawMeta.themeName === 'string' && rawMeta.themeName.trim()
      ? rawMeta.themeName.trim().slice(0, 48)
      : undefined;
  if ('themeName' in rawMeta && (typeof rawMeta.themeName !== 'string' || !rawMeta.themeName.trim())) {
    pushErr('"meta.themeName" must be a non-empty string.');
  }

  const boardName =
    typeof rawMeta.boardName === 'string' && rawMeta.boardName.trim()
      ? rawMeta.boardName.trim().slice(0, 32)
      : DEFAULT_BOARD_NAME;
  if (
    'boardName' in rawMeta &&
    (typeof rawMeta.boardName !== 'string' ||
      !rawMeta.boardName.trim() ||
      rawMeta.boardName.trim().length > 32)
  ) {
    pushErr('"meta.boardName" must be a 1–32 character string (e.g., "MONOPOLY", "CEYLONOPOLY").');
  }

  const rawEdition =
    typeof rawMeta.edition === 'string' && rawMeta.edition.trim()
      ? rawMeta.edition.trim().slice(0, 36)
      : undefined;
  if (
    'edition' in rawMeta &&
    (typeof rawMeta.edition !== 'string' ||
      !rawMeta.edition.trim() ||
      rawMeta.edition.trim().length > 36)
  ) {
    pushErr('"meta.edition" must be a 1–36 character string (e.g., "Global Edition").');
  }

  const edition = (rawEdition || rawThemeName || DEFAULT_BOARD_EDITION).slice(0, 36);
  const themeName = (rawThemeName || rawEdition || 'Custom Board').slice(0, 48);

  const newspaperName =
    typeof rawMeta.newspaperName === 'string' && rawMeta.newspaperName.trim()
      ? rawMeta.newspaperName.trim().slice(0, 48)
      : DEFAULT_NEWSPAPER_NAME;
  if (
    'newspaperName' in rawMeta &&
    rawMeta.newspaperName !== undefined &&
    rawMeta.newspaperName !== '' &&
    (typeof rawMeta.newspaperName !== 'string' ||
      !rawMeta.newspaperName.trim() ||
      rawMeta.newspaperName.trim().length > 48)
  ) {
    pushErr('"meta.newspaperName" must be a 1–48 character string (e.g., "The Mono Chronicle").');
  }

  let accentColor: string | undefined;
  if ('accentColor' in rawMeta && rawMeta.accentColor !== undefined && rawMeta.accentColor !== '') {
    if (typeof rawMeta.accentColor !== 'string' || !HEX_COLOR_RE.test(rawMeta.accentColor.trim())) {
      pushErr('"meta.accentColor" must be a valid hex color (#RRGGBB).');
    } else {
      accentColor = rawMeta.accentColor.trim().toUpperCase();
    }
  }

  let surfaceColor: string | undefined;
  if ('surfaceColor' in rawMeta && rawMeta.surfaceColor !== undefined && rawMeta.surfaceColor !== '') {
    if (typeof rawMeta.surfaceColor !== 'string' || !HEX_COLOR_RE.test(rawMeta.surfaceColor.trim())) {
      pushErr('"meta.surfaceColor" must be a valid hex color (#RRGGBB).');
    } else {
      surfaceColor = rawMeta.surfaceColor.trim().toUpperCase();
    }
  }

  let chanceDeckName: string | undefined;
  if ('chanceDeckName' in rawMeta && rawMeta.chanceDeckName !== undefined && rawMeta.chanceDeckName !== '') {
    if (
      typeof rawMeta.chanceDeckName !== 'string' ||
      !rawMeta.chanceDeckName.trim() ||
      rawMeta.chanceDeckName.trim().length > 40
    ) {
      pushErr('"meta.chanceDeckName" must be a 1–40 character string (e.g., "Destiny Cards").');
    } else {
      chanceDeckName = rawMeta.chanceDeckName.trim().slice(0, 40);
    }
  }

  let communityChestDeckName: string | undefined;
  if (
    'communityChestDeckName' in rawMeta &&
    rawMeta.communityChestDeckName !== undefined &&
    rawMeta.communityChestDeckName !== ''
  ) {
    if (
      typeof rawMeta.communityChestDeckName !== 'string' ||
      !rawMeta.communityChestDeckName.trim() ||
      rawMeta.communityChestDeckName.trim().length > 40
    ) {
      pushErr(
        '"meta.communityChestDeckName" must be a 1–40 character string (e.g., "Royal Treasury").'
      );
    } else {
      communityChestDeckName = rawMeta.communityChestDeckName.trim().slice(0, 40);
    }
  }

  const readOptionalDevLabel = (key: string, labelExample: string): string | undefined => {
    if (!(key in rawMeta) || rawMeta[key] === undefined || rawMeta[key] === '') return undefined;
    if (
      typeof rawMeta[key] !== 'string' ||
      !(rawMeta[key] as string).trim() ||
      (rawMeta[key] as string).trim().length > 24
    ) {
      pushErr(`"meta.${key}" must be a 1–24 character string (e.g., "${labelExample}").`);
      return undefined;
    }
    return (rawMeta[key] as string).trim().slice(0, 24);
  };

  const developmentUnitSingular = readOptionalDevLabel('developmentUnitSingular', 'Outpost');
  const developmentUnitPlural = readOptionalDevLabel('developmentUnitPlural', 'Outposts');
  const developmentMajorSingular = readOptionalDevLabel('developmentMajorSingular', 'Citadel');
  const developmentMajorPlural = readOptionalDevLabel('developmentMajorPlural', 'Citadels');

  const currencySymbol =
    typeof rawMeta.currencySymbol === 'string' && rawMeta.currencySymbol.trim()
      ? rawMeta.currencySymbol.trim().slice(0, 4)
      : '$';
  if (
    'currencySymbol' in rawMeta &&
    (typeof rawMeta.currencySymbol !== 'string' ||
      !rawMeta.currencySymbol.trim() ||
      rawMeta.currencySymbol.trim().length > 4)
  ) {
    pushErr('"meta.currencySymbol" must be a 1–4 character string (e.g., "$", "£", "LKR").');
  }

  const currencyCode =
    typeof rawMeta.currencyCode === 'string' && rawMeta.currencyCode.trim()
      ? rawMeta.currencyCode.trim().toUpperCase().slice(0, 8)
      : currencySymbol.toUpperCase().slice(0, 8);
  if (
    'currencyCode' in rawMeta &&
    (typeof rawMeta.currencyCode !== 'string' ||
      !rawMeta.currencyCode.trim() ||
      rawMeta.currencyCode.trim().length > 8)
  ) {
    pushErr('"meta.currencyCode" must be a 1–8 character string (e.g., "USD", "GBP", "LKR").');
  }

  let goSalary = 2000;
  if ('goSalary' in rawMeta) {
    if (!isNonNegativeFinite(rawMeta.goSalary, 100_000)) {
      pushErr('"meta.goSalary" must be a number between 0 and 100,000.');
    } else {
      goSalary = Math.round(rawMeta.goSalary);
    }
  }

  const version =
    typeof rawMeta.version === 'string' && rawMeta.version.trim()
      ? rawMeta.version.trim().slice(0, 16)
      : BOARD_SETUP_SCHEMA_VERSION;

  // Tiles validation (exact 40 tiles, unique indices 0..39)
  const rawTiles = raw.tiles as unknown[];
  if (rawTiles.length !== 40) {
    pushErr(`"tiles" must contain exactly 40 tiles (found ${rawTiles.length}).`);
  }

  const seenIndices = new Set<number>();
  const normalizedTiles: BoardSetupTile[] = [];
  let propertyCount = 0;

  for (let i = 0; i < rawTiles.length; i++) {
    const item = rawTiles[i];
    if (!isPlainObject(item)) {
      pushErr(`Tile at position ${i} must be an object.`);
      continue;
    }

    const idx = item.index;
    if (typeof idx !== 'number' || !Number.isInteger(idx) || idx < 0 || idx > 39) {
      pushErr(`Tile at position ${i} has invalid "index" (must be an integer from 0 to 39).`);
      continue;
    }
    if (seenIndices.has(idx)) {
      pushErr(`Duplicate tile index #${idx} found. Every index 0–39 must appear once.`);
      continue;
    }
    seenIndices.add(idx);

    const tileType = item.type;
    if (
      typeof tileType !== 'string' ||
      !(VALID_BOARD_SETUP_TILE_TYPES as readonly string[]).includes(tileType)
    ) {
      pushErr(`Tile #${idx} has invalid "type" (${String(tileType)}).`);
      continue;
    }
    const typedType = tileType as BoardSetupTileType;

    if (typeof item.name !== 'string' || !item.name.trim()) {
      pushErr(`Tile #${idx} must have a non-empty "name".`);
      continue;
    }
    const name = item.name.trim().slice(0, 48);

    const baseSpace = MONOPOLY_GLOBAL_SPACES[idx];
    const isDeedTile = Boolean(baseSpace?.defaultDeed);
    if (isDeedTile) propertyCount += 1;

    let colorGroup: string | undefined;
    if ('colorGroup' in item && item.colorGroup !== undefined && item.colorGroup !== null && item.colorGroup !== '') {
      if (typeof item.colorGroup !== 'string' || !HEX_COLOR_RE.test(item.colorGroup.trim())) {
        pushErr(
          `Tile #${idx} ("${name}") has invalid hex "colorGroup" (${String(item.colorGroup)}). Use #RRGGBB format.`
        );
      } else {
        colorGroup = item.colorGroup.trim().toUpperCase();
      }
    } else if (typedType === 'property') {
      pushErr(`Property tile #${idx} ("${name}") requires a valid hex "colorGroup" (#RRGGBB).`);
    }

    let groupName: string | undefined;
    if ('groupName' in item && item.groupName !== undefined && item.groupName !== null && item.groupName !== '') {
      if (typeof item.groupName !== 'string' || !item.groupName.trim() || item.groupName.trim().length > 40) {
        pushErr(`Tile #${idx} ("${name}") "groupName" must be a 1–40 character string.`);
      } else {
        groupName = item.groupName.trim().slice(0, 40);
      }
    }

    let icon: string | undefined;
    if ('icon' in item && item.icon !== undefined && item.icon !== null && item.icon !== '') {
      if (typeof item.icon !== 'string') {
        pushErr(`Tile #${idx} ("${name}") "icon" must be a string icon name.`);
      } else {
        const normalizedIcon = item.icon.trim().toLowerCase().replace(/-/g, '_');
        if (!TILE_ICON_RE.test(normalizedIcon)) {
          pushErr(`Tile #${idx} ("${name}") has invalid "icon" (${String(item.icon)}).`);
        } else {
          icon = normalizedIcon;
        }
      }
    }

    const tileOut: BoardSetupTile = {
      index: idx,
      type: typedType,
      name,
      ...(groupName ? { groupName } : {}),
      ...(icon ? { icon } : {}),
      ...(colorGroup ? { colorGroup } : {}),
    };

    if (typedType === 'property' || typedType === 'airport' || typedType === 'utility' || isDeedTile) {
      if ('price' in item && item.price !== undefined) {
        if (!isNonNegativeFinite(item.price)) {
          pushErr(`Tile #${idx} ("${name}") has invalid "price" (must be a non-negative number).`);
        } else {
          tileOut.price = Math.round(item.price);
        }
      } else if (isDeedTile) {
        pushErr(`Deed tile #${idx} ("${name}") is missing numeric "price".`);
      }

      if ('mortgageValue' in item && item.mortgageValue !== undefined) {
        if (!isNonNegativeFinite(item.mortgageValue)) {
          pushErr(`Tile #${idx} ("${name}") has invalid "mortgageValue".`);
        } else {
          tileOut.mortgageValue = Math.round(item.mortgageValue);
        }
      }

      if ('houseCost' in item && item.houseCost !== undefined) {
        if (!isNonNegativeFinite(item.houseCost)) {
          pushErr(`Tile #${idx} ("${name}") has invalid "houseCost".`);
        } else {
          tileOut.houseCost = Math.round(item.houseCost);
        }
      }

      if ('rent' in item && item.rent !== undefined) {
        if (!Array.isArray(item.rent) || item.rent.length === 0 || item.rent.length > 6) {
          pushErr(`Tile #${idx} ("${name}") "rent" must be an array of 1–6 non-negative numbers.`);
        } else if (item.rent.some((r) => !isNonNegativeFinite(r))) {
          pushErr(`Tile #${idx} ("${name}") "rent" contains a negative or non-numeric value.`);
        } else {
          const rounded = (item.rent as number[]).map((r) => Math.round(r));
          while (rounded.length < 6) rounded.push(0);
          tileOut.rent = rounded;
        }
      } else if (typedType === 'property') {
        pushErr(`Property tile #${idx} ("${name}") is missing "rent" array [base, 1H, 2H, 3H, 4H, hotel].`);
      }
    }

    if (typedType === 'tax') {
      if ('taxAmount' in item && item.taxAmount !== undefined) {
        if (!isNonNegativeFinite(item.taxAmount)) {
          pushErr(`Tax tile #${idx} ("${name}") has invalid "taxAmount".`);
        } else {
          tileOut.taxAmount = Math.round(item.taxAmount);
        }
      } else {
        tileOut.taxAmount = getDefaultTaxAmount(idx);
      }
    }

    normalizedTiles.push(tileOut);
  }

  // Ensure exact 0..39 coverage
  if (rawTiles.length === 40 && seenIndices.size < 40) {
    const missing: number[] = [];
    for (let idx = 0; idx < 40; idx++) {
      if (!seenIndices.has(idx)) missing.push(idx);
    }
    if (missing.length > 0) {
      pushErr(`Missing tile indices: ${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}.`);
    }
  }

  // Cards validation helper
  const validateDeck = (rawDeck: unknown[], expectedDeck: CardDeckType, label: string): BoardSetupCard[] => {
    if (rawDeck.length === 0) {
      pushErr(`"${label}" must contain at least 1 card.`);
      return [];
    }
    if (rawDeck.length > 60) {
      pushErr(`"${label}" supports at most 60 cards (found ${rawDeck.length}).`);
      return [];
    }
    const seenIds = new Set<string>();
    const out: BoardSetupCard[] = [];

    for (let i = 0; i < rawDeck.length; i++) {
      const card = rawDeck[i];
      if (!isPlainObject(card)) {
        pushErr(`${label}[${i}] must be a card object.`);
        continue;
      }
      const id = typeof card.id === 'string' ? card.id.trim() : '';
      if (!SAFE_ID_RE.test(id)) {
        pushErr(
          `${label}[${i}] has invalid "id" ("${id}"). Use 1–64 letters, numbers, "_" or "-".`
        );
        continue;
      }
      if (seenIds.has(id)) {
        pushErr(`${label} contains duplicate card id "${id}".`);
        continue;
      }
      seenIds.add(id);

      if (card.deck !== undefined && card.deck !== expectedDeck) {
        pushErr(`${label}[${i}] ("${id}") has mismatched "deck" ("${String(card.deck)}"), expected "${expectedDeck}".`);
        continue;
      }

      if (typeof card.title !== 'string' || !card.title.trim()) {
        pushErr(`${label}[${i}] ("${id}") must have a non-empty "title".`);
        continue;
      }
      if (typeof card.description !== 'string' || !card.description.trim()) {
        pushErr(`${label}[${i}] ("${id}") must have a non-empty "description".`);
        continue;
      }

      const rawAction = card.actionType;
      if (
        typeof rawAction !== 'string' ||
        !(VALID_CARD_ACTION_TYPES as readonly string[]).includes(rawAction)
      ) {
        pushErr(
          `${label}[${i}] ("${id}") has invalid "actionType" ("${String(rawAction)}"). Valid: ${VALID_CARD_ACTION_TYPES.join(', ')}.`
        );
        continue;
      }
      const actionType = rawAction as CardActionType;

      const rawParams = card.params === undefined ? {} : card.params;
      if (!isPlainObject(rawParams)) {
        pushErr(`${label}[${i}] ("${id}") "params" must be an object.`);
        continue;
      }

      // Targeted param checks before sanitizing
      if (actionType === 'move_to_tile') {
        const tid = typeof rawParams.targetTileId === 'string' ? rawParams.targetTileId.trim() : '';
        if (!tid || !SAFE_ID_RE.test(tid)) {
          pushErr(`${label}[${i}] ("${id}") requires a valid "params.targetTileId".`);
          continue;
        }
      }
      if (actionType === 'move_relative') {
        const steps = Number(rawParams.steps);
        if (!Number.isFinite(steps) || steps < -39 || steps > 39) {
          pushErr(`${label}[${i}] ("${id}") requires "params.steps" between -39 and 39.`);
          continue;
        }
      }
      if (
        actionType === 'collect_from_bank' ||
        actionType === 'pay_to_bank' ||
        actionType === 'collect_from_all_players' ||
        actionType === 'pay_all_players'
      ) {
        if (!isNonNegativeFinite(rawParams.amount)) {
          pushErr(`${label}[${i}] ("${id}") requires a non-negative "params.amount".`);
          continue;
        }
      }
      if (actionType === 'repairs') {
        if (
          ('houseCost' in rawParams && !isNonNegativeFinite(rawParams.houseCost)) ||
          ('hotelCost' in rawParams && !isNonNegativeFinite(rawParams.hotelCost))
        ) {
          pushErr(`${label}[${i}] ("${id}") requires non-negative "params.houseCost" and "params.hotelCost".`);
          continue;
        }
      }

      out.push({
        id,
        deck: expectedDeck,
        title: card.title.trim().slice(0, 80),
        description: card.description.trim().slice(0, 300),
        actionType,
        params: sanitizeCardParams(actionType, rawParams as BoardCardParams),
      });
    }

    return out;
  };

  const chanceCards = validateDeck(raw.chanceCards as unknown[], 'chance', 'chanceCards');
  const communityChestCards = validateDeck(
    raw.communityChestCards as unknown[],
    'community_chest',
    'communityChestCards'
  );

  // Check duplicate IDs across both decks (Firestore stores both decks in boardCards/{cardId})
  const chanceIds = new Set(chanceCards.map((c) => c.id));
  for (const c of communityChestCards) {
    if (chanceIds.has(c.id)) {
      pushErr(`Card id "${c.id}" is duplicated across chanceCards and communityChestCards.`);
    }
  }

  // Optional settings overrides
  let settings: BoardSetupRuleSettings | undefined;
  if ('settings' in raw && raw.settings !== undefined) {
    if (!isPlainObject(raw.settings)) {
      pushErr('"settings" must be an object if provided.');
    } else {
      const s: BoardSetupRuleSettings = {};
      if ('mortgageDefaultRounds' in raw.settings && raw.settings.mortgageDefaultRounds !== undefined) {
        if (!isNonNegativeFinite(raw.settings.mortgageDefaultRounds, 50)) {
          pushErr('"settings.mortgageDefaultRounds" must be between 0 and 50.');
        } else {
          s.mortgageDefaultRounds = Math.round(raw.settings.mortgageDefaultRounds);
        }
      }
      if ('jailBailFine' in raw.settings && raw.settings.jailBailFine !== undefined) {
        if (!isNonNegativeFinite(raw.settings.jailBailFine, 100_000)) {
          pushErr('"settings.jailBailFine" must be between 0 and 100,000.');
        } else {
          s.jailBailFine = Math.round(raw.settings.jailBailFine);
        }
      }
      if ('startingCash' in raw.settings && raw.settings.startingCash !== undefined) {
        if (!isNonNegativeFinite(raw.settings.startingCash, 1_000_000)) {
          pushErr('"settings.startingCash" must be between 0 and 1,000,000.');
        } else {
          s.startingCash = Math.round(raw.settings.startingCash);
        }
      }
      if ('passGoAmount' in raw.settings && raw.settings.passGoAmount !== undefined) {
        if (!isNonNegativeFinite(raw.settings.passGoAmount, 100_000)) {
          pushErr('"settings.passGoAmount" must be between 0 and 100,000.');
        } else {
          s.passGoAmount = Math.round(raw.settings.passGoAmount);
        }
      }
      if (Object.keys(s).length > 0) {
        settings = s;
      }
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  normalizedTiles.sort((a, b) => a.index - b.index);
  const resolvedGoSalary = settings?.passGoAmount ?? goSalary;

  const data: BoardSetupJson = {
    meta: {
      boardName,
      edition,
      newspaperName,
      themeName,
      currencySymbol,
      currencyCode,
      goSalary: resolvedGoSalary,
      version,
      ...(accentColor ? { accentColor } : {}),
      ...(surfaceColor ? { surfaceColor } : {}),
      ...(chanceDeckName ? { chanceDeckName } : {}),
      ...(communityChestDeckName ? { communityChestDeckName } : {}),
      ...(developmentUnitSingular ? { developmentUnitSingular } : {}),
      ...(developmentUnitPlural ? { developmentUnitPlural } : {}),
      ...(developmentMajorSingular ? { developmentMajorSingular } : {}),
      ...(developmentMajorPlural ? { developmentMajorPlural } : {}),
    },
    tiles: normalizedTiles,
    chanceCards,
    communityChestCards,
    ...(settings ? { settings } : {}),
  };

  return {
    valid: true,
    data,
    summary: {
      boardName,
      edition,
      newspaperName,
      themeName,
      currencySymbol,
      currencyCode,
      goSalary: resolvedGoSalary,
      ...(accentColor ? { accentColor } : {}),
      ...(surfaceColor ? { surfaceColor } : {}),
      ...(chanceDeckName ? { chanceDeckName } : {}),
      ...(communityChestDeckName ? { communityChestDeckName } : {}),
      ...(developmentUnitSingular ? { developmentUnitSingular } : {}),
      ...(developmentUnitPlural ? { developmentUnitPlural } : {}),
      ...(developmentMajorSingular ? { developmentMajorSingular } : {}),
      ...(developmentMajorPlural ? { developmentMajorPlural } : {}),
      tileCount: normalizedTiles.length,
      propertyCount,
      chanceCount: chanceCards.length,
      communityChestCount: communityChestCards.length,
      hasRuleOverrides: Boolean(settings),
      mortgageDefaultRounds: settings?.mortgageDefaultRounds,
    },
  };
}

export function buildFirestoreBoardCardDoc(
  card: BoardSetupCard,
  passGoAmount: number,
  spaces: BoardSpaceConfig[] = MONOPOLY_GLOBAL_SPACES
) {
  const sanitizedParams = sanitizeCardParams(card.actionType, card.params);
  return {
    id: card.id,
    deck: card.deck,
    title: card.title.trim().slice(0, 80) || 'Untitled Card',
    description: card.description.trim().slice(0, 300) || 'Card instructions.',
    category: getCardCategoryForAction(card.actionType),
    actionSummary: formatCardActionSummary(
      { actionType: card.actionType, params: sanitizedParams, actionSummary: '' },
      passGoAmount,
      spaces
    ),
    actionType: card.actionType,
    params: sanitizedParams,
    isPlaceholder: false,
  };
}

export function downloadJsonFile(filename: string, data: unknown): void {
  const safeName = filename.endsWith('.json') ? filename : `${filename}.json`;
  const json = JSON.stringify(data, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
