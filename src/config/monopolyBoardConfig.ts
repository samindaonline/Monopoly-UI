import type {
  BoardCard,
  BoardSpaceConfig,
  BoardSpaceOverride,
  PropertyColorGroup,
  PropertyDeedData,
} from '../types/monopoly';

export interface TokenOption {
  id: string;
  name: string;
  subtitle: string;
}

export const BOARD_TOKENS: TokenOption[] = [
  { id: 'top_hat', name: 'Top Hat', subtitle: 'Classic gentleman hat' },
  { id: 'race_car', name: 'Roadster', subtitle: 'Vintage grand prix racer' },
  { id: 'battleship', name: 'Battleship', subtitle: 'Naval flagship' },
  { id: 'scottie_dog', name: 'Scottie Dog', subtitle: 'Loyal terrier' },
  { id: 'boot', name: 'Old Boot', subtitle: 'Explorer work boot' },
  { id: 'thimble', name: 'Thimble', subtitle: 'Tailor silver thimble' },
  { id: 'wheelbarrow', name: 'Wheelbarrow', subtitle: 'Builder barrow' },
  { id: 'cat', name: 'Lucky Cat', subtitle: 'Seated feline' },
  { id: 'globe', name: 'World Globe', subtitle: 'Global edition sphere' },
  { id: 'airplane', name: 'Jetliner', subtitle: 'International flight' },
  { id: 'rocket', name: 'Rocket', subtitle: 'Orbital shuttle' },
  { id: 'crown', name: 'Crown', subtitle: 'Sovereign crown' },
];

export const COLOR_GROUP_META: Record<
  PropertyColorGroup,
  { label: string; hex: string; headerText: string; badgeClass: string }
> = {
  brown: {
    label: 'Brown Group',
    hex: '#7C4A2D',
    headerText: '#FFFFFF',
    badgeClass: 'bg-[#7C4A2D] text-white',
  },
  light_blue: {
    label: 'Light Blue Group',
    hex: '#38BDF8',
    headerText: '#0F172A',
    badgeClass: 'bg-sky-400 text-slate-900',
  },
  pink: {
    label: 'Purple Group',
    hex: '#A855F7',
    headerText: '#FFFFFF',
    badgeClass: 'bg-purple-500 text-white',
  },
  orange: {
    label: 'Orange Group',
    hex: '#F97316',
    headerText: '#FFFFFF',
    badgeClass: 'bg-orange-500 text-white',
  },
  red: {
    label: 'Red Group',
    hex: '#DC2626',
    headerText: '#FFFFFF',
    badgeClass: 'bg-red-600 text-white',
  },
  yellow: {
    label: 'Yellow Group',
    hex: '#FACC15',
    headerText: '#0F172A',
    badgeClass: 'bg-yellow-400 text-slate-900',
  },
  green: {
    label: 'Green Group',
    hex: '#16A34A',
    headerText: '#FFFFFF',
    badgeClass: 'bg-green-600 text-white',
  },
  dark_blue: {
    label: 'Dark Blue Group',
    hex: '#1D4ED8',
    headerText: '#FFFFFF',
    badgeClass: 'bg-blue-700 text-white',
  },
  railroad: {
    label: 'Airport',
    hex: '#334155',
    headerText: '#FFFFFF',
    badgeClass: 'bg-slate-700 text-white',
  },
  utility: {
    label: 'Utility',
    hex: '#0D9488',
    headerText: '#FFFFFF',
    badgeClass: 'bg-teal-600 text-white',
  },
};

export const COLOR_GROUP_SORT_ORDER: PropertyColorGroup[] = [
  'brown',
  'light_blue',
  'pink',
  'orange',
  'red',
  'yellow',
  'green',
  'dark_blue',
  'railroad',
  'utility',
];

function makeCityDeed(params: {
  id: string;
  propertyName: string;
  colorGroup: PropertyColorGroup;
  purchasePrice: number;
  baseRent: number;
  rent1House: number;
  rent2Houses: number;
  rent3Houses: number;
  rent4Houses: number;
  rentHotel: number;
  houseCost: number;
  hotelCost: number;
}): NonNullable<BoardSpaceConfig['defaultDeed']> {
  return {
    id: params.id,
    propertyName: params.propertyName,
    colorGroup: params.colorGroup,
    purchasePrice: params.purchasePrice,
    mortgageValue: Math.round(params.purchasePrice / 2),
    baseRent: params.baseRent,
    rent1House: params.rent1House,
    rent2Houses: params.rent2Houses,
    rent3Houses: params.rent3Houses,
    rent4Houses: params.rent4Houses,
    rentHotel: params.rentHotel,
    houseCost: params.houseCost,
    hotelCost: params.hotelCost,
    houses: 0,
    hasHotel: false,
    configStatus: 'configured',
  };
}

function makeAirportDeed(id: string, propertyName: string): NonNullable<BoardSpaceConfig['defaultDeed']> {
  return {
    id,
    propertyName,
    colorGroup: 'railroad',
    purchasePrice: 2000,
    mortgageValue: 1000,
    baseRent: 250, // 1 Airport owned
    rent1House: 500, // 2 Airports owned
    rent2Houses: 1000, // 3 Airports owned
    rent3Houses: 2000, // 4 Airports owned
    rent4Houses: 0,
    rentHotel: 0,
    houseCost: 0,
    hotelCost: 0,
    houses: 0,
    hasHotel: false,
    configStatus: 'configured',
  };
}

function makeUtilityDeed(id: string, propertyName: string): NonNullable<BoardSpaceConfig['defaultDeed']> {
  return {
    id,
    propertyName,
    colorGroup: 'utility',
    purchasePrice: 1500,
    mortgageValue: 750,
    baseRent: 40, // 40x dice roll (1 utility owned)
    rent1House: 100, // 100x dice roll (2 utilities owned)
    rent2Houses: 0,
    rent3Houses: 0,
    rent4Houses: 0,
    rentHotel: 0,
    houseCost: 0,
    hotelCost: 0,
    houses: 0,
    hasHotel: false,
    configStatus: 'configured',
  };
}

export const MONOPOLY_GLOBAL_SPACES: BoardSpaceConfig[] = [
  {
    id: 'space_00_go',
    index: 0,
    name: 'GO',
    subtitle: 'Collect 2,000',
    type: 'corner_go',
    icon: 'go',
    configStatus: 'configured',
  },
  {
    id: 'space_01_tokyo',
    index: 1,
    name: 'Tokyo',
    subtitle: 'Brown Group',
    type: 'property',
    colorGroup: 'brown',
    deedRef: 'deed_01_tokyo',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_01_tokyo',
      propertyName: 'Tokyo',
      colorGroup: 'brown',
      purchasePrice: 600,
      baseRent: 20,
      rent1House: 100,
      rent2Houses: 300,
      rent3Houses: 900,
      rent4Houses: 1600,
      rentHotel: 2500,
      houseCost: 500,
      hotelCost: 500,
    }),
  },
  {
    id: 'space_02_chest_1',
    index: 2,
    name: 'Community Chest',
    subtitle: 'Draw Card',
    type: 'community_chest',
    icon: 'chest',
    configStatus: 'configured',
  },
  {
    id: 'space_03_seoul',
    index: 3,
    name: 'Seoul',
    subtitle: 'Brown Group',
    type: 'property',
    colorGroup: 'brown',
    deedRef: 'deed_03_seoul',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_03_seoul',
      propertyName: 'Seoul',
      colorGroup: 'brown',
      purchasePrice: 600,
      baseRent: 40,
      rent1House: 200,
      rent2Houses: 600,
      rent3Houses: 1800,
      rent4Houses: 3200,
      rentHotel: 4500,
      houseCost: 500,
      hotelCost: 500,
    }),
  },
  {
    id: 'space_04_income_tax',
    index: 4,
    name: 'Income Tax',
    subtitle: 'Pay 2,000',
    type: 'tax',
    icon: 'tax',
    configStatus: 'configured',
  },
  {
    id: 'space_05_amsterdam_airport',
    index: 5,
    name: 'Amsterdam Airport',
    subtitle: 'Airport',
    type: 'railroad',
    colorGroup: 'railroad',
    deedRef: 'deed_05_amsterdam_airport',
    icon: 'train',
    configStatus: 'configured',
    defaultDeed: makeAirportDeed('deed_05_amsterdam_airport', 'Amsterdam Airport'),
  },
  {
    id: 'space_06_shanghai',
    index: 6,
    name: 'Shanghai',
    subtitle: 'Light Blue Group',
    type: 'property',
    colorGroup: 'light_blue',
    deedRef: 'deed_06_shanghai',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_06_shanghai',
      propertyName: 'Shanghai',
      colorGroup: 'light_blue',
      purchasePrice: 1000,
      baseRent: 60,
      rent1House: 300,
      rent2Houses: 900,
      rent3Houses: 2700,
      rent4Houses: 4000,
      rentHotel: 5500,
      houseCost: 500,
      hotelCost: 500,
    }),
  },
  {
    id: 'space_07_chance_1',
    index: 7,
    name: 'Chance',
    subtitle: 'Draw Card',
    type: 'chance',
    icon: 'chance',
    configStatus: 'configured',
  },
  {
    id: 'space_08_taipei',
    index: 8,
    name: 'Taipei',
    subtitle: 'Light Blue Group',
    type: 'property',
    colorGroup: 'light_blue',
    deedRef: 'deed_08_taipei',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_08_taipei',
      propertyName: 'Taipei',
      colorGroup: 'light_blue',
      purchasePrice: 1000,
      baseRent: 60,
      rent1House: 300,
      rent2Houses: 900,
      rent3Houses: 2700,
      rent4Houses: 4000,
      rentHotel: 5500,
      houseCost: 500,
      hotelCost: 500,
    }),
  },
  {
    id: 'space_09_sydney',
    index: 9,
    name: 'Sydney',
    subtitle: 'Light Blue Group',
    type: 'property',
    colorGroup: 'light_blue',
    deedRef: 'deed_09_sydney',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_09_sydney',
      propertyName: 'Sydney',
      colorGroup: 'light_blue',
      purchasePrice: 1200,
      baseRent: 80,
      rent1House: 400,
      rent2Houses: 1000,
      rent3Houses: 3000,
      rent4Houses: 4500,
      rentHotel: 6000,
      houseCost: 500,
      hotelCost: 500,
    }),
  },
  {
    id: 'space_10_jail',
    index: 10,
    name: 'Jail / Just Visiting',
    subtitle: 'In Jail / Visiting',
    type: 'corner_jail',
    icon: 'jail',
    configStatus: 'configured',
  },
  {
    id: 'space_11_djakarta',
    index: 11,
    name: 'Djakarta',
    subtitle: 'Purple Group',
    type: 'property',
    colorGroup: 'pink',
    deedRef: 'deed_11_djakarta',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_11_djakarta',
      propertyName: 'Djakarta',
      colorGroup: 'pink',
      purchasePrice: 1400,
      baseRent: 100,
      rent1House: 500,
      rent2Houses: 1500,
      rent3Houses: 4500,
      rent4Houses: 6250,
      rentHotel: 7500,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_12_electricity',
    index: 12,
    name: 'Electricity',
    subtitle: 'Utility',
    type: 'utility',
    colorGroup: 'utility',
    deedRef: 'deed_12_electricity',
    icon: 'electric',
    configStatus: 'configured',
    defaultDeed: makeUtilityDeed('deed_12_electricity', 'Electricity'),
  },
  {
    id: 'space_13_mumbai',
    index: 13,
    name: 'Mumbai',
    subtitle: 'Purple Group',
    type: 'property',
    colorGroup: 'pink',
    deedRef: 'deed_13_mumbai',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_13_mumbai',
      propertyName: 'Mumbai',
      colorGroup: 'pink',
      purchasePrice: 1400,
      baseRent: 100,
      rent1House: 500,
      rent2Houses: 1500,
      rent3Houses: 4500,
      rent4Houses: 6250,
      rentHotel: 7500,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_14_dubai',
    index: 14,
    name: 'Dubai',
    subtitle: 'Purple Group',
    type: 'property',
    colorGroup: 'pink',
    deedRef: 'deed_14_dubai',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_14_dubai',
      propertyName: 'Dubai',
      colorGroup: 'pink',
      purchasePrice: 1600,
      baseRent: 120,
      rent1House: 600,
      rent2Houses: 1800,
      rent3Houses: 5000,
      rent4Houses: 7000,
      rentHotel: 9000,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_15_chicago_airport',
    index: 15,
    name: 'Chicago Airport',
    subtitle: 'Airport',
    type: 'railroad',
    colorGroup: 'railroad',
    deedRef: 'deed_15_chicago_airport',
    icon: 'train',
    configStatus: 'configured',
    defaultDeed: makeAirportDeed('deed_15_chicago_airport', 'Chicago Airport'),
  },
  {
    id: 'space_16_cairo',
    index: 16,
    name: 'Cairo',
    subtitle: 'Orange Group',
    type: 'property',
    colorGroup: 'orange',
    deedRef: 'deed_16_cairo',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_16_cairo',
      propertyName: 'Cairo',
      colorGroup: 'orange',
      purchasePrice: 1800,
      baseRent: 140,
      rent1House: 700,
      rent2Houses: 2000,
      rent3Houses: 5500,
      rent4Houses: 7500,
      rentHotel: 9500,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_17_chest_2',
    index: 17,
    name: 'Community Chest',
    subtitle: 'Draw Card',
    type: 'community_chest',
    icon: 'chest',
    configStatus: 'configured',
  },
  {
    id: 'space_18_istanbul',
    index: 18,
    name: 'Istanbul',
    subtitle: 'Orange Group',
    type: 'property',
    colorGroup: 'orange',
    deedRef: 'deed_18_istanbul',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_18_istanbul',
      propertyName: 'Istanbul',
      colorGroup: 'orange',
      purchasePrice: 1800,
      baseRent: 140,
      rent1House: 700,
      rent2Houses: 2000,
      rent3Houses: 5500,
      rent4Houses: 7500,
      rentHotel: 9500,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_19_athens',
    index: 19,
    name: 'Athens',
    subtitle: 'Orange Group',
    type: 'property',
    colorGroup: 'orange',
    deedRef: 'deed_19_athens',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_19_athens',
      propertyName: 'Athens',
      colorGroup: 'orange',
      purchasePrice: 2000,
      baseRent: 160,
      rent1House: 800,
      rent2Houses: 2200,
      rent3Houses: 6000,
      rent4Houses: 8000,
      rentHotel: 10000,
      houseCost: 1000,
      hotelCost: 1000,
    }),
  },
  {
    id: 'space_20_free_parking',
    index: 20,
    name: 'Free Parking',
    subtitle: 'Rest Space',
    type: 'corner_free_parking',
    icon: 'parking',
    configStatus: 'configured',
  },
  {
    id: 'space_21_rome',
    index: 21,
    name: 'Rome',
    subtitle: 'Red Group',
    type: 'property',
    colorGroup: 'red',
    deedRef: 'deed_21_rome',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_21_rome',
      propertyName: 'Rome',
      colorGroup: 'red',
      purchasePrice: 2200,
      baseRent: 180,
      rent1House: 900,
      rent2Houses: 2500,
      rent3Houses: 7000,
      rent4Houses: 8750,
      rentHotel: 10500,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_22_chance_2',
    index: 22,
    name: 'Chance',
    subtitle: 'Draw Card',
    type: 'chance',
    icon: 'chance',
    configStatus: 'configured',
  },
  {
    id: 'space_23_madrid',
    index: 23,
    name: 'Madrid',
    subtitle: 'Red Group',
    type: 'property',
    colorGroup: 'red',
    deedRef: 'deed_23_madrid',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_23_madrid',
      propertyName: 'Madrid',
      colorGroup: 'red',
      purchasePrice: 2200,
      baseRent: 200,
      rent1House: 1000,
      rent2Houses: 3000,
      rent3Houses: 7500,
      rent4Houses: 9750,
      rentHotel: 11000,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_24_paris',
    index: 24,
    name: 'Paris',
    subtitle: 'Red Group',
    type: 'property',
    colorGroup: 'red',
    deedRef: 'deed_24_paris',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_24_paris',
      propertyName: 'Paris',
      colorGroup: 'red',
      purchasePrice: 2400,
      baseRent: 180,
      rent1House: 900,
      rent2Houses: 2500,
      rent3Houses: 7000,
      rent4Houses: 8750,
      rentHotel: 10500,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_25_hong_kong_airport',
    index: 25,
    name: 'Hong Kong Airport',
    subtitle: 'Airport',
    type: 'railroad',
    colorGroup: 'railroad',
    deedRef: 'deed_25_hong_kong_airport',
    icon: 'train',
    configStatus: 'configured',
    defaultDeed: makeAirportDeed('deed_25_hong_kong_airport', 'Hong Kong Airport'),
  },
  {
    id: 'space_26_berlin',
    index: 26,
    name: 'Berlin',
    subtitle: 'Yellow Group',
    type: 'property',
    colorGroup: 'yellow',
    deedRef: 'deed_26_berlin',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_26_berlin',
      propertyName: 'Berlin',
      colorGroup: 'yellow',
      purchasePrice: 2600,
      baseRent: 220,
      rent1House: 1100,
      rent2Houses: 3300,
      rent3Houses: 8000,
      rent4Houses: 9750,
      rentHotel: 11500,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_27_moscow',
    index: 27,
    name: 'Moscow',
    subtitle: 'Yellow Group',
    type: 'property',
    colorGroup: 'yellow',
    deedRef: 'deed_27_moscow',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_27_moscow',
      propertyName: 'Moscow',
      colorGroup: 'yellow',
      purchasePrice: 2600,
      baseRent: 220,
      rent1House: 1100,
      rent2Houses: 3300,
      rent3Houses: 8000,
      rent4Houses: 9750,
      rentHotel: 11500,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_28_water_works',
    index: 28,
    name: 'Water Works',
    subtitle: 'Utility',
    type: 'utility',
    colorGroup: 'utility',
    deedRef: 'deed_28_water_works',
    icon: 'water',
    configStatus: 'configured',
    defaultDeed: makeUtilityDeed('deed_28_water_works', 'Water Works'),
  },
  {
    id: 'space_29_london',
    index: 29,
    name: 'London',
    subtitle: 'Yellow Group',
    type: 'property',
    colorGroup: 'yellow',
    deedRef: 'deed_29_london',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_29_london',
      propertyName: 'London',
      colorGroup: 'yellow',
      purchasePrice: 2800,
      baseRent: 240,
      rent1House: 1200,
      rent2Houses: 3600,
      rent3Houses: 8500,
      rent4Houses: 10250,
      rentHotel: 12000,
      houseCost: 1500,
      hotelCost: 1500,
    }),
  },
  {
    id: 'space_30_go_to_jail',
    index: 30,
    name: 'Go To Jail',
    subtitle: 'Move to Space 10',
    type: 'corner_go_to_jail',
    icon: 'police',
    configStatus: 'configured',
  },
  {
    id: 'space_31_toronto',
    index: 31,
    name: 'Toronto',
    subtitle: 'Green Group',
    type: 'property',
    colorGroup: 'green',
    deedRef: 'deed_31_toronto',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_31_toronto',
      propertyName: 'Toronto',
      colorGroup: 'green',
      purchasePrice: 3000,
      baseRent: 260,
      rent1House: 1300,
      rent2Houses: 3900,
      rent3Houses: 9000,
      rent4Houses: 11000,
      rentHotel: 12750,
      houseCost: 2000,
      hotelCost: 2000,
    }),
  },
  {
    id: 'space_32_washington',
    index: 32,
    name: 'Washington',
    subtitle: 'Green Group',
    type: 'property',
    colorGroup: 'green',
    deedRef: 'deed_32_washington',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_32_washington',
      propertyName: 'Washington',
      colorGroup: 'green',
      purchasePrice: 3000,
      baseRent: 260,
      rent1House: 1300,
      rent2Houses: 3900,
      rent3Houses: 9000,
      rent4Houses: 11000,
      rentHotel: 12750,
      houseCost: 2000,
      hotelCost: 2000,
    }),
  },
  {
    id: 'space_33_chest_3',
    index: 33,
    name: 'Community Chest',
    subtitle: 'Draw Card',
    type: 'community_chest',
    icon: 'chest',
    configStatus: 'configured',
  },
  {
    id: 'space_34_new_york',
    index: 34,
    name: 'New York',
    subtitle: 'Green Group',
    type: 'property',
    colorGroup: 'green',
    deedRef: 'deed_34_new_york',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_34_new_york',
      propertyName: 'New York',
      colorGroup: 'green',
      purchasePrice: 3200,
      baseRent: 280,
      rent1House: 1500,
      rent2Houses: 4500,
      rent3Houses: 10000,
      rent4Houses: 12000,
      rentHotel: 14000,
      houseCost: 2000,
      hotelCost: 2000,
    }),
  },
  {
    id: 'space_35_singapore_airport',
    index: 35,
    name: 'Singapore Airport',
    subtitle: 'Airport',
    type: 'railroad',
    colorGroup: 'railroad',
    deedRef: 'deed_35_singapore_airport',
    icon: 'train',
    configStatus: 'configured',
    defaultDeed: makeAirportDeed('deed_35_singapore_airport', 'Singapore Airport'),
  },
  {
    id: 'space_36_chance_3',
    index: 36,
    name: 'Chance',
    subtitle: 'Draw Card',
    type: 'chance',
    icon: 'chance',
    configStatus: 'configured',
  },
  {
    id: 'space_37_mexico',
    index: 37,
    name: 'Mexico',
    subtitle: 'Dark Blue Group',
    type: 'property',
    colorGroup: 'dark_blue',
    deedRef: 'deed_37_mexico',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_37_mexico',
      propertyName: 'Mexico',
      colorGroup: 'dark_blue',
      purchasePrice: 3500,
      baseRent: 350,
      rent1House: 1700,
      rent2Houses: 5000,
      rent3Houses: 11000,
      rent4Houses: 13000,
      rentHotel: 15000,
      houseCost: 2000,
      hotelCost: 2000,
    }),
  },
  {
    id: 'space_38_tax_on_goods',
    index: 38,
    name: 'Tax on Goods',
    subtitle: 'Pay 1,000',
    type: 'tax',
    icon: 'diamond',
    configStatus: 'configured',
  },
  {
    id: 'space_39_rio_de_janeiro',
    index: 39,
    name: 'Rio de Janeiro',
    subtitle: 'Dark Blue Group',
    type: 'property',
    colorGroup: 'dark_blue',
    deedRef: 'deed_39_rio_de_janeiro',
    icon: 'landmark',
    configStatus: 'configured',
    defaultDeed: makeCityDeed({
      id: 'deed_39_rio_de_janeiro',
      propertyName: 'Rio de Janeiro',
      colorGroup: 'dark_blue',
      purchasePrice: 4000,
      baseRent: 500,
      rent1House: 2000,
      rent2Houses: 6000,
      rent3Houses: 14000,
      rent4Houses: 17000,
      rentHotel: 20000,
      houseCost: 2000,
      hotelCost: 2000,
    }),
  },
];

export const DEFAULT_CHANCE_CARDS: BoardCard[] = [
  {
    id: 'chance_01_go_back_3',
    deck: 'chance',
    title: 'Go Back 3 Spaces',
    description: 'Go back 3 spaces.',
    category: 'move',
    actionSummary: 'Move back 3 spaces',
    actionType: 'move_relative',
    params: { steps: -3, passGoBonus: false },
    isPlaceholder: false,
  },
  {
    id: 'chance_02_speeding_fine',
    deck: 'chance',
    title: 'Speeding Fine',
    description: 'Speeding fine — pay 200.',
    category: 'cash',
    actionSummary: 'Pay 200 to Bank',
    actionType: 'pay_to_bank',
    params: { amount: 200 },
    isPlaceholder: false,
  },
  {
    id: 'chance_03_advance_to_go',
    deck: 'chance',
    title: 'Advance to GO',
    description: 'Advance to GO. Collect 2,000.',
    category: 'move',
    actionSummary: 'Move to GO (+Pass GO bonus)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_00_go', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_04_bank_dividend',
    deck: 'chance',
    title: 'Bank Dividend',
    description: 'Bank pays you dividend of 500.',
    category: 'cash',
    actionSummary: 'Collect 500 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 500 },
    isPlaceholder: false,
  },
  {
    id: 'chance_05_trip_hongkong',
    deck: 'chance',
    title: 'Take a Trip to Hong Kong Airport',
    description: 'Take a trip to Hong Kong Airport. If you pass GO, collect 2,000.',
    category: 'move',
    actionSummary: 'Move to Hong Kong Airport (+2,000 if passing GO)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_25_hong_kong_airport', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_06_go_to_jail',
    deck: 'chance',
    title: 'Go to Jail',
    description: 'Go to Jail. Go directly to Jail. Do not pass GO, do not collect 2,000.',
    category: 'jail',
    actionSummary: 'Move directly to Jail (no Pass GO)',
    actionType: 'go_to_jail',
    params: { passGoBonus: false },
    isPlaceholder: false,
  },
  {
    id: 'chance_07_general_repairs',
    deck: 'chance',
    title: 'General Property Repairs',
    description: 'Make general repairs on all your properties: pay 250 per house and 1,000 per hotel.',
    category: 'cash',
    actionSummary: 'Pay 250 per house & 1,000 per hotel',
    actionType: 'repairs',
    params: { houseCost: 250, hotelCost: 1000 },
    isPlaceholder: false,
  },
  {
    id: 'chance_08_charity_donation',
    deck: 'chance',
    title: 'Donation to Charity',
    description: 'Pay donation to charity of 150.',
    category: 'cash',
    actionSummary: 'Pay 150 to Bank',
    actionType: 'pay_to_bank',
    params: { amount: 150 },
    isPlaceholder: false,
  },
  {
    id: 'chance_09_building_loan',
    deck: 'chance',
    title: 'Building Loan Matures',
    description: 'Your building loan matures. Collect 1,500.',
    category: 'cash',
    actionSummary: 'Collect 1,500 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 1500 },
    isPlaceholder: false,
  },
  {
    id: 'chance_10_chairman',
    deck: 'chance',
    title: 'Chairman of the Board',
    description: 'You have been elected Chairman of the Board. Pay each player 500.',
    category: 'cash',
    actionSummary: 'Pay 500 to every other player',
    actionType: 'pay_all_players',
    params: { amount: 500 },
    isPlaceholder: false,
  },
  {
    id: 'chance_11_advance_djakarta',
    deck: 'chance',
    title: 'Advance to Djakarta',
    description: 'Advance to Djakarta. If you pass GO, collect 2,000.',
    category: 'move',
    actionSummary: 'Move to Djakarta (+2,000 if passing GO)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_11_djakarta', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_12_advance_rio',
    deck: 'chance',
    title: 'Advance to Rio de Janeiro',
    description: 'Advance to Rio de Janeiro.',
    category: 'move',
    actionSummary: 'Move to Rio de Janeiro',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_39_rio_de_janeiro', passGoBonus: false },
    isPlaceholder: false,
  },
  {
    id: 'chance_13_nearest_airport',
    deck: 'chance',
    title: 'Advance to Nearest Airport',
    description:
      'Advance to the nearest Airport. If unowned, you may buy it from the Bank. If owned, pay owner twice the rental to which they are otherwise entitled.',
    category: 'move',
    actionSummary: 'Move to Nearest Airport (2× rent if owned)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'nearest_airport', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_14_nearest_utility',
    deck: 'chance',
    title: 'Advance to Nearest Utility',
    description:
      'Advance to the nearest Utility. If unowned, you may buy it from the Bank. If owned, throw the dice and pay owner a total 100 times the amount thrown.',
    category: 'move',
    actionSummary: 'Move to Nearest Utility (100× dice if owned)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'nearest_utility', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_15_advance_paris',
    deck: 'chance',
    title: 'Advance to Paris',
    description: 'Advance to Paris. If you pass GO, collect 2,000.',
    category: 'move',
    actionSummary: 'Move to Paris (+2,000 if passing GO)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_24_paris', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chance_16_get_out_of_jail_free',
    deck: 'chance',
    title: 'Get Out of Jail Free',
    description: 'Get Out of Jail Free. This card may be kept until needed.',
    category: 'jail',
    actionSummary: 'Keep a Get Out of Jail Free card',
    actionType: 'get_out_of_jail_free',
    params: {},
    isPlaceholder: false,
  },
];

export const DEFAULT_COMMUNITY_CHEST_CARDS: BoardCard[] = [
  {
    id: 'chest_01_beauty_contest',
    deck: 'community_chest',
    title: 'Second Prize in Beauty Contest',
    description: 'You have won second prize in a beauty contest. Collect 100.',
    category: 'cash',
    actionSummary: 'Collect 100 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 100 },
    isPlaceholder: false,
  },
  {
    id: 'chest_02_inherit',
    deck: 'community_chest',
    title: 'You Inherit',
    description: 'You inherit 1,000.',
    category: 'cash',
    actionSummary: 'Collect 1,000 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 1000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_03_get_out_of_jail_free',
    deck: 'community_chest',
    title: 'Get Out of Jail Free',
    description: 'Get Out of Jail Free. Keep this card until needed.',
    category: 'jail',
    actionSummary: 'Keep a Get Out of Jail Free card',
    actionType: 'get_out_of_jail_free',
    params: {},
    isPlaceholder: false,
  },
  {
    id: 'chest_04_consultancy_fee',
    deck: 'community_chest',
    title: 'Consultancy Fee',
    description: 'Receive 250 consultancy fee.',
    category: 'cash',
    actionSummary: 'Collect 250 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 250 },
    isPlaceholder: false,
  },
  {
    id: 'chest_05_birthday',
    deck: 'community_chest',
    title: "It's Your Birthday",
    description: "It's your birthday! Collect 100 from every player.",
    category: 'cash',
    actionSummary: 'Collect 100 from every other player',
    actionType: 'collect_from_all_players',
    params: { amount: 100 },
    isPlaceholder: false,
  },
  {
    id: 'chest_06_school_fee',
    deck: 'community_chest',
    title: 'School Fees',
    description: 'Pay school fee of 500.',
    category: 'cash',
    actionSummary: 'Pay 500 to Bank',
    actionType: 'pay_to_bank',
    params: { amount: 500 },
    isPlaceholder: false,
  },
  {
    id: 'chest_07_income_tax_refund',
    deck: 'community_chest',
    title: 'Income Tax Refund',
    description: 'Income tax refunded. Collect 2,000.',
    category: 'cash',
    actionSummary: 'Collect 2,000 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 2000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_08_advance_to_go',
    deck: 'community_chest',
    title: 'Advance to GO',
    description: 'Advance to GO. Collect 2,000.',
    category: 'move',
    actionSummary: 'Move to GO (+Pass GO bonus)',
    actionType: 'move_to_tile',
    params: { targetTileId: 'space_00_go', passGoBonus: true },
    isPlaceholder: false,
  },
  {
    id: 'chest_09_bank_error',
    deck: 'community_chest',
    title: 'Bank Error in Your Favor',
    description: 'Bank error in your favor. Collect 2,000.',
    category: 'cash',
    actionSummary: 'Collect 2,000 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 2000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_10_go_to_jail',
    deck: 'community_chest',
    title: 'Go to Jail',
    description: 'Go to Jail. Do not pass GO, do not collect 2,000.',
    category: 'jail',
    actionSummary: 'Move directly to Jail (no Pass GO)',
    actionType: 'go_to_jail',
    params: { passGoBonus: false },
    isPlaceholder: false,
  },
  {
    id: 'chest_11_hospital_fee',
    deck: 'community_chest',
    title: 'Hospital Fee',
    description: 'Pay hospital fee of 1,000.',
    category: 'cash',
    actionSummary: 'Pay 1,000 to Bank',
    actionType: 'pay_to_bank',
    params: { amount: 1000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_12_holiday_fund',
    deck: 'community_chest',
    title: 'Holiday Fund Matures',
    description: 'Holiday fund matures. Receive 1,000.',
    category: 'cash',
    actionSummary: 'Collect 1,000 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 1000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_13_life_insurance',
    deck: 'community_chest',
    title: 'Life Insurance Matures',
    description: 'Life insurance matures. Collect 1,000.',
    category: 'cash',
    actionSummary: 'Collect 1,000 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 1000 },
    isPlaceholder: false,
  },
  {
    id: 'chest_14_doctor_fees',
    deck: 'community_chest',
    title: 'Doctor Fees',
    description: 'Pay doctor fees of 500.',
    category: 'cash',
    actionSummary: 'Pay 500 to Bank',
    actionType: 'pay_to_bank',
    params: { amount: 500 },
    isPlaceholder: false,
  },
  {
    id: 'chest_15_stock_sale',
    deck: 'community_chest',
    title: 'Sale of Stock',
    description: 'From sale of stock you get 500.',
    category: 'cash',
    actionSummary: 'Collect 500 from Bank',
    actionType: 'collect_from_bank',
    params: { amount: 500 },
    isPlaceholder: false,
  },
  {
    id: 'chest_16_street_repair',
    deck: 'community_chest',
    title: 'Street Repairs',
    description: 'You are assessed for street repair: pay 400 per house and 1,150 per hotel.',
    category: 'cash',
    actionSummary: 'Pay 400 per house & 1,150 per hotel',
    actionType: 'repairs',
    params: { houseCost: 400, hotelCost: 1150 },
    isPlaceholder: false,
  },
];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function getContrastTextColor(hex: string): string {
  if (!HEX_COLOR_RE.test(hex)) return '#FFFFFF';
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  // Relative perceptual luminance (YIQ)
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 158 ? '#0F172A' : '#FFFFFF';
}

export function getDeedColorHex(deed: Pick<PropertyDeedData, 'colorGroup' | 'colorHex'>): string {
  if (deed.colorHex && HEX_COLOR_RE.test(deed.colorHex)) {
    return deed.colorHex;
  }
  return COLOR_GROUP_META[deed.colorGroup].hex;
}

export function getDeedHeaderText(deed: Pick<PropertyDeedData, 'colorGroup' | 'colorHex'>): string {
  if (deed.colorHex && HEX_COLOR_RE.test(deed.colorHex)) {
    return getContrastTextColor(deed.colorHex);
  }
  return COLOR_GROUP_META[deed.colorGroup].headerText;
}

export function getGroupColorOverrides(
  spaceOverrides?: Record<number, BoardSpaceOverride>
): Partial<Record<PropertyColorGroup, string>> {
  const result: Partial<Record<PropertyColorGroup, string>> = {};
  if (!spaceOverrides) return result;
  for (const space of MONOPOLY_GLOBAL_SPACES) {
    if (!space.colorGroup || result[space.colorGroup]) continue;
    const hex = spaceOverrides[space.index]?.colorHex;
    if (hex && HEX_COLOR_RE.test(hex)) {
      result[space.colorGroup] = hex;
    }
  }
  return result;
}

export function getDefaultTaxAmount(spaceIndex: number): number {
  return spaceIndex === 4 ? 2000 : spaceIndex === 38 ? 1000 : 0;
}

export function getSpaceTaxAmount(
  space: BoardSpaceConfig,
  override?: BoardSpaceOverride
): number {
  if (
    typeof override?.taxAmount === 'number' &&
    Number.isFinite(override.taxAmount) &&
    override.taxAmount >= 0
  ) {
    return Math.round(override.taxAmount);
  }
  return getDefaultTaxAmount(space.index);
}

export function resolveSpaceDeed(
  space: BoardSpaceConfig,
  override?: BoardSpaceOverride
): PropertyDeedData | null {
  if (!space.defaultDeed) return null;
  const d = space.defaultDeed;
  const hasConfiguredOverride = override?.configStatus === 'configured';
  const colorHex =
    override?.colorHex && HEX_COLOR_RE.test(override.colorHex)
      ? override.colorHex
      : undefined;
  const groupName = override?.groupName?.trim() ? override.groupName.trim().slice(0, 40) : undefined;
  const icon = override?.icon?.trim() ? override.icon.trim().toLowerCase().slice(0, 32) : undefined;
  return {
    id: d.id,
    propertyName: (hasConfiguredOverride && override?.name?.trim()) || space.name,
    colorGroup: d.colorGroup,
    ...(colorHex ? { colorHex } : {}),
    ...(groupName ? { groupName } : {}),
    ...(icon ? { icon } : {}),
    purchasePrice: hasConfiguredOverride ? (override.purchasePrice ?? d.purchasePrice) : d.purchasePrice,
    mortgageValue: hasConfiguredOverride ? (override.mortgageValue ?? d.mortgageValue) : d.mortgageValue,
    baseRent: hasConfiguredOverride ? (override.baseRent ?? d.baseRent) : d.baseRent,
    rent1House: hasConfiguredOverride ? (override.rent1House ?? d.rent1House) : d.rent1House,
    rent2Houses: hasConfiguredOverride ? (override.rent2Houses ?? d.rent2Houses) : d.rent2Houses,
    rent3Houses: hasConfiguredOverride ? (override.rent3Houses ?? d.rent3Houses) : d.rent3Houses,
    rent4Houses: hasConfiguredOverride ? (override.rent4Houses ?? d.rent4Houses) : d.rent4Houses,
    rentHotel: hasConfiguredOverride ? (override.rentHotel ?? d.rentHotel) : d.rentHotel,
    houseCost: hasConfiguredOverride ? (override.houseCost ?? d.houseCost) : d.houseCost,
    hotelCost: hasConfiguredOverride ? (override.hotelCost ?? d.hotelCost) : d.hotelCost,
    ownerId: override?.ownerId ?? null,
    ownerName: override?.ownerName ?? null,
    ownershipStatus: override?.ownershipStatus ?? 'unowned',
    mortgageRoundsRemaining:
      override?.mortgageRoundsRemaining !== undefined ? override.mortgageRoundsRemaining : null,
    mortgagedAtRound:
      override?.mortgagedAtRound !== undefined ? override.mortgagedAtRound : null,
    houses: override?.hasHotel
      ? 0
      : Math.max(0, Math.min(4, Math.round(override?.houses ?? d.houses ?? 0))),
    hasHotel: Boolean(override?.hasHotel ?? d.hasHotel),
    configStatus: hasConfiguredOverride ? 'configured' : space.configStatus,
  };
}

export const BANK_TOTAL_HOUSES = 32;
export const BANK_TOTAL_HOTELS = 12;

export function getUnmortgageCost(mortgageValue: number): number {
  const safe = Math.max(0, Math.round(Number(mortgageValue) || 0));
  if (safe === 0) return 0;
  return Math.round(safe * 1.1);
}

export function getColorGroupSpaces(colorGroup: PropertyColorGroup): BoardSpaceConfig[] {
  return MONOPOLY_GLOBAL_SPACES.filter((s) => s.colorGroup === colorGroup);
}

export function doesOwnerHoldFullColorGroup(
  colorGroup: PropertyColorGroup,
  ownerId: string | null | undefined,
  spaceOverrides: Record<number, BoardSpaceOverride>
): boolean {
  if (!ownerId || colorGroup === 'railroad' || colorGroup === 'utility') {
    return false;
  }
  const groupSpaces = getColorGroupSpaces(colorGroup);
  if (groupSpaces.length === 0) return false;
  return groupSpaces.every((s) => {
    const deed = resolveSpaceDeed(s, spaceOverrides[s.index]);
    return Boolean(deed && deed.ownerId === ownerId && deed.ownershipStatus === 'owned');
  });
}

export interface BankBuildingSupply {
  usedHouses: number;
  usedHotels: number;
  remainingHouses: number;
  remainingHotels: number;
}

export function getBankBuildingSupply(
  spaceOverrides: Record<number, BoardSpaceOverride>
): BankBuildingSupply {
  let usedHouses = 0;
  let usedHotels = 0;
  for (const s of MONOPOLY_GLOBAL_SPACES) {
    if (s.type !== 'property') continue;
    const deed = resolveSpaceDeed(s, spaceOverrides[s.index]);
    if (!deed || deed.ownershipStatus !== 'owned') continue;
    if (deed.hasHotel) {
      usedHotels += 1;
    } else if (deed.houses > 0) {
      usedHouses += Math.min(4, Math.max(0, deed.houses));
    }
  }
  return {
    usedHouses,
    usedHotels,
    remainingHouses: Math.max(0, BANK_TOTAL_HOUSES - usedHouses),
    remainingHotels: Math.max(0, BANK_TOTAL_HOTELS - usedHotels),
  };
}

export function getCurrentDeedRent(
  deed: PropertyDeedData,
  ownedGroupCount?: number,
  ownsFullColorGroup?: boolean
): number {
  if (deed.ownershipStatus === 'mortgaged') return 0;
  if (deed.colorGroup === 'railroad') {
    const count = Math.max(1, Math.min(4, ownedGroupCount ?? 1));
    switch (count) {
      case 2:
        return deed.rent1House || 500;
      case 3:
        return deed.rent2Houses || 1000;
      case 4:
        return deed.rent3Houses || 2000;
      default:
        return deed.baseRent || 250;
    }
  }
  if (deed.colorGroup === 'utility') {
    return 0; // Utility rent is 40x (1 owned) or 100x (2 owned) the dice roll
  }
  if (deed.hasHotel) return deed.rentHotel;
  switch (deed.houses) {
    case 1:
      return deed.rent1House;
    case 2:
      return deed.rent2Houses;
    case 3:
      return deed.rent3Houses;
    case 4:
      return deed.rent4Houses;
    default:
      return ownsFullColorGroup ? deed.baseRent * 2 : deed.baseRent;
  }
}

export function getGridPositionForSpace(
  index: number
): { row: number; col: number; side: 'corner' | 'bottom' | 'left' | 'top' | 'right' } {
  const i = ((index % 40) + 40) % 40;
  if (i === 0) return { row: 11, col: 11, side: 'corner' };
  if (i >= 1 && i <= 9) return { row: 11, col: 11 - i, side: 'bottom' };
  if (i === 10) return { row: 11, col: 1, side: 'corner' };
  if (i >= 11 && i <= 19) return { row: 11 - (i - 10), col: 1, side: 'left' };
  if (i === 20) return { row: 1, col: 1, side: 'corner' };
  if (i >= 21 && i <= 29) return { row: 1, col: 1 + (i - 20), side: 'top' };
  if (i === 30) return { row: 1, col: 11, side: 'corner' };
  return { row: 1 + (i - 30), col: 11, side: 'right' };
}
