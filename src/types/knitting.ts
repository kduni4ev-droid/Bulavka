export type AppMode = 'sewing' | 'knitting';

export type KnittingCraft = 'knitting' | 'crochet';

export type KnittingCategory =
  | 'sweater'
  | 'hat_scarf'
  | 'socks_mittens'
  | 'blanket_home'
  | 'toys'
  | 'kids'
  | 'accessories';

export type YarnWeight = 'fingering' | 'dk' | 'worsted' | 'bulky';

export type KnittingDifficulty = 'beginner' | 'intermediate' | 'advanced';

export interface KnittingPattern {
  id: string;
  title: string;
  originalTitle?: string;
  excerpt: string;
  sourceName: string;
  sourceUrl: string;
  pdfUrl?: string;
  imageUrl: string;
  images?: string[];
  craft: KnittingCraft;
  category: KnittingCategory;
  yarnWeight: YarnWeight;
  difficulty: KnittingDifficulty;
  language: 'ru' | 'en';
}

export interface UserNeedle {
  id: string;
  kind: 'circular' | 'dpn' | 'straight' | 'crochet_hook';
  sizeMm: number;
  cableCm?: number;
  material: string;
  notes?: string;
}

export interface YarnStashItem {
  id: string;
  name: string;
  composition: string;
  weight: YarnWeight;
  metersPer100g: number;
  skeins: number;
  gramsPerSkein: number;
  color: string;
  lotNumber?: string;
  pricePerSkein?: number;
  notes: string;
  photoStorageId?: string;
  createdAt: string;
}

export interface KnittingProjectStep {
  id: string;
  title: string;
  done: boolean;
}

export interface KnittingProject {
  id: string;
  title: string;
  craft: KnittingCraft;
  sourceUrl?: string;
  yarnStashId?: string;
  usedSkeins?: number;
  yarnDeducted?: boolean;
  needleMm: number;
  gaugeStitches10cm?: number;
  gaugeRows10cm?: number;
  currentRow: number;
  repeatRow: number;
  repeatLength: number;
  status: 'planned' | 'in_progress' | 'done';
  notes: string;
  steps: KnittingProjectStep[];
  createdAt: string;
}
