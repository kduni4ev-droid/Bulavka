export type MachineCategory = 'sewing' | 'overlock' | 'coverstitch';

export interface MachineSpec {
  id: string;
  brand: string;
  model: string;
  category: MachineCategory;
  categoryLabel: string;
  shuttleType?: string;
  threadsCount?: number;
  tensionNote: string;
  defaultTensionOffset?: number;
  threadingOrder?: string[];
  tips: string;
}

export interface UserMachine {
  specId: string;
  nickname?: string;
  needleHours: number; // 0-8h recommended before needle change
  currentNeedle: string;
}

export type FabricGroup = 'knit' | 'woven' | 'delicate' | 'heavy';

export interface FabricSpec {
  id: string;
  name: string;
  group: FabricGroup;
  groupLabel: string;
  stretch: 'нет' | 'средняя' | 'высокая';
  weight: string;
  needleType: string;
  needleSize: string;
  threadType: string;
  sewingSettings: {
    stitch: string;
    lengthMm: string;
    tension: number; // baseline 1-9
    foot: string;
    presserPressure: string;
  };
  overlockSettings: {
    seamType: string;
    leftNeedle: number;
    rightNeedle: number;
    upperLooper: number;
    lowerLooper: number;
    differential: string;
    stitchLength: string;
    knifeWidth: string;
  };
  coverstitchSettings: {
    needles: string;
    leftNeedle: number;
    rightNeedle: number;
    looper: number;
    differential: string;
    stitchLength: string;
  };
  vtoTip: string;
  proTip: string;
}

export interface TroubleshootCase {
  id: string;
  machineCategory: 'sewing' | 'overlock';
  symptom: string;
  shortDesc: string;
  likelyCause: string;
  steps: string[];
}

export interface StashItem {
  id: string;
  name: string;
  fabricId: string;
  meters: number;
  widthCm: number;
  color: string;
  status: 'in_stock' | 'reserved' | 'used';
  isScrap?: boolean;
  pricePerMeter?: number;
  prewashed: boolean;
  notes: string;
  photoStorageId?: string;
  photoDataUrl?: string;
  createdAt: string;
}

export interface ProjectStep {
  id: string;
  title: string;
  done: boolean;
  note?: string;
}

export interface SewingProject {
  id: string;
  title: string;
  template: string;
  stashItemId?: string;
  sizeLabel: string;
  status: 'planned' | 'in_progress' | 'done';
  adjustments: string;
  pdfStorageId?: string;
  pdfFileName?: string;
  sourceUrl?: string;
  fitScaleX?: number; // % width adjustment (e.g. 100 = 1:1)
  fitScaleY?: number; // % height/length adjustment (e.g. 96 = shorter)
  profileId?: string;
  usedMeters?: number;
  fabricDeducted?: boolean;
  fabricCost?: number;
  notionsCost?: number;
  steps: ProjectStep[];
  createdAt: string;
}

export interface GlossaryTerm {
  term: string;
  short: string;
  details: string;
}

export type PatternCategory =
  | 'dress'
  | 'top'
  | 'skirt'
  | 'pants'
  | 'outerwear'
  | 'knitwear'
  | 'accessories';

export type PatternDifficulty = 'beginner' | 'intermediate' | 'advanced';
export type PatternAudience = 'women' | 'kids' | 'unisex';

export interface ParsedPattern {
  id: string;
  title: string;
  originalTitle?: string;
  excerpt: string;
  sourceName: string;
  sourceUrl: string;
  pdfUrl?: string;
  imageUrl: string;
  images?: string[];
  language: 'ru' | 'en';
  sizeRange: string;
  baseHeightCm: number;
  category: PatternCategory;
  audience: PatternAudience;
  fabricGroup: FabricGroup;
  difficulty: PatternDifficulty;
  recommendedMeters: number;
}

export interface UserMeasurements {
  heightCm: number;
  bustCm: number;
  waistCm: number;
  hipsCm: number;
}

export interface MeasurementProfile extends UserMeasurements {
  id: string;
  name: string;
}

export interface CommunityReview {
  id: string;
  patternId: string;
  patternTitle: string;
  author: string;
  heightCm: number;
  sizeRu: number;
  fabric: string;
  rating: number;
  adjustments: string;
  createdAt: string;
}


