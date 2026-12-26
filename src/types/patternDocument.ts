export interface MmPoint {
  x: number; // millimeters (1 unit = 1 mm)
  y: number; // millimeters (1 unit = 1 mm)
}

export type PathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'C'; cp1x: number; cp1y: number; cp2x: number; cp2y: number; x: number; y: number }
  | { type: 'Q'; cpx: number; cpy: number; x: number; y: number }
  | { type: 'Z' };

export type PatternLineRole =
  | 'contour'
  | 'seam_allowance'
  | 'grainline'
  | 'notch'
  | 'dart'
  | 'guide';

export interface PatternLayer {
  id: string;
  name: string;
  color: string;
  visible: boolean;
}

export interface PatternPath {
  id: string;
  layerId: string;
  pieceId: string;
  role: PatternLineRole;
  strokeColor: string;
  strokeWidthMm?: number;
  dashed?: boolean;
  closed: boolean;
  commands: PathCommand[];
}

export interface PatternPiece {
  id: string;
  name: string;
  labelPos: MmPoint;
}

export interface PatternDocument {
  id: string;
  title: string;
  units: 'mm';
  widthMm: number;
  heightMm: number;
  layers: PatternLayer[];
  pieces: PatternPiece[];
  paths: PatternPath[];
}
