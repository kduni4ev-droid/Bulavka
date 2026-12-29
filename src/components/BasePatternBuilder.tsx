import { useMemo, useState } from 'react';
import { Download, Ruler, Scissors, Projector, Printer, Sliders } from 'lucide-react';
import type { UserMeasurements } from '../types';
import type { PathCommand, PatternDocument, PatternPath, PatternPiece } from '../types/patternDocument';
import {
  computeCommandsLengthMm,
  exportPatternDocumentToPdf,
  offsetClosedPathMm,
  patternDocumentToSvgString,
} from '../utils/patternGeometry';
import { patternDocumentToDxfString } from '../utils/patternFormatParsers';

interface BasePatternBuilderProps {
  measurements: UserMeasurements;
  setMeasurements: React.Dispatch<React.SetStateAction<UserMeasurements>>;
  onSaveToProjects: (title: string, summary: string, sizeLabel: string) => void;
  onOpenPdfInProjector: (name: string, bytes: Uint8Array, openPrint?: boolean) => void;
  onOpenInVectorEditor?: (doc: PatternDocument) => void;
}

type BaseBlockType = 'straight_skirt' | 'circle_skirt' | 'bodice_block' | 'sweatshirt_block';
type NecklineType = 'round' | 'vneck' | 'boat';

export function BasePatternBuilder({
  measurements,
  setMeasurements,
  onSaveToProjects,
  onOpenPdfInProjector,
  onOpenInVectorEditor,
}: BasePatternBuilderProps) {
  const [blockType, setBlockType] = useState<BaseBlockType>('bodice_block');
  const [lengthDeltaCm, setLengthDeltaCm] = useState<number>(0);
  const [sleeveDeltaCm, setSleeveDeltaCm] = useState<number>(0);
  const [easeCm, setEaseCm] = useState<number>(4);
  const [allowanceMm, setAllowanceMm] = useState<number>(10);

  // Node editor controls for Neckline
  const [necklineType, setNecklineType] = useState<NecklineType>('round');
  const [neckWidthDeltaMm, setNeckWidthDeltaMm] = useState<number>(0);
  const [neckDepthDeltaMm, setNeckDepthDeltaMm] = useState<number>(0);

  const [exporting, setExporting] = useState(false);

  const { heightCm, bustCm, waistCm, hipsCm } = measurements;

  // Build real 1:1 millimeter PatternDocument
  const built = useMemo(() => {
    const hipDepthMm = heightCm * 1.15; // ~193 mm
    const backWaistMm = heightCm * 2.45; // ~412 mm
    const armholeDepthMm = (bustCm * 0.1 + 11.5) * 10;

    const layers = [
      { id: 'contour', name: 'Контур детали', color: '#C85A3F', visible: true },
      { id: 'allowance', name: `Припуск ${allowanceMm} мм`, color: '#4B6B58', visible: allowanceMm > 0 },
      { id: 'guides', name: 'Разметка и вытачки', color: '#1F1D1B', visible: true },
    ];

    const paths: PatternPath[] = [];
    const pieces: PatternPiece[] = [];
    let widthMm = 500;
    let heightMm = 600;
    let title = '';
    let summary: string[] = [];
    let necklineArcCm: number | null = null;

    if (blockType === 'straight_skirt') {
      const lenMm = Math.max(300, 620 + lengthDeltaCm * 10);
      const halfHipsMm = ((hipsCm + easeCm) / 2) * 10;
      const halfWaistMm = ((waistCm + easeCm * 0.5) / 2) * 10;
      const totalDartMm = Math.max(0, halfHipsMm - halfWaistMm);
      const sideDartMm = totalDartMm * 0.5;
      const backW = halfHipsMm / 2 - 5;
      const frontW = halfHipsMm / 2 + 5;
      const gap = 50;

      // Back piece (mm)
      const backCmds: PathCommand[] = [
        { type: 'M', x: 0, y: 0 },
        { type: 'L', x: backW - sideDartMm / 2, y: 0 },
        { type: 'Q', cpx: backW, cpy: hipDepthMm * 0.5, x: backW, y: hipDepthMm },
        { type: 'L', x: backW, y: lenMm },
        { type: 'L', x: 0, y: lenMm },
        { type: 'Z' },
      ];
      paths.push({
        id: 'skirt-back',
        layerId: 'contour',
        pieceId: 'back',
        role: 'contour',
        strokeColor: '#C85A3F',
        strokeWidthMm: 0.9,
        closed: true,
        commands: backCmds,
      });

      // Front piece (mm)
      const fx = backW + gap;
      const frontCmds: PathCommand[] = [
        { type: 'M', x: fx + sideDartMm / 2, y: 0 },
        { type: 'L', x: fx + frontW, y: 0 },
        { type: 'L', x: fx + frontW, y: lenMm },
        { type: 'L', x: fx, y: lenMm },
        { type: 'L', x: fx, y: hipDepthMm },
        { type: 'Q', cpx: fx, cpy: hipDepthMm * 0.5, x: fx + sideDartMm / 2, y: 0 },
        { type: 'Z' },
      ];
      paths.push({
        id: 'skirt-front',
        layerId: 'contour',
        pieceId: 'front',
        role: 'contour',
        strokeColor: '#C85A3F',
        strokeWidthMm: 0.9,
        closed: true,
        commands: frontCmds,
      });

      // Hip line guide
      paths.push({
        id: 'skirt-hip-guide',
        layerId: 'guides',
        pieceId: 'back',
        role: 'guide',
        strokeColor: '#6E675F',
        strokeWidthMm: 0.5,
        dashed: true,
        closed: false,
        commands: [
          { type: 'M', x: 0, y: hipDepthMm },
          { type: 'L', x: backW, y: hipDepthMm },
          { type: 'M', x: fx, y: hipDepthMm },
          { type: 'L', x: fx + frontW, y: hipDepthMm },
        ],
      });

      // Clipper2 seam allowance
      if (allowanceMm > 0) {
        [backCmds, frontCmds].forEach((cmds, idx) => {
          const offsets = offsetClosedPathMm(cmds, allowanceMm);
          offsets.forEach((off, j) => {
            paths.push({
              id: `skirt-sa-${idx}-${j}`,
              layerId: 'allowance',
              pieceId: idx === 0 ? 'back' : 'front',
              role: 'seam_allowance',
              strokeColor: '#4B6B58',
              strokeWidthMm: 0.6,
              dashed: true,
              closed: true,
              commands: off,
            });
          });
        });
      }

      pieces.push(
        { id: 'back', name: 'Back (Spinka)', labelPos: { x: 25, y: lenMm * 0.5 } },
        { id: 'front', name: 'Front (Pered)', labelPos: { x: fx + 25, y: lenMm * 0.5 } }
      );
      widthMm = fx + frontW + allowanceMm * 2;
      heightMm = lenMm + allowanceMm * 2;
      title = 'Базовая прямая юбка (мм)';
      summary = [
        `Длина юбки: ${(lenMm / 10).toFixed(1)} см · Линия бёдер: ${(hipDepthMm / 10).toFixed(1)} см`,
        `Спинка: ${(backW / 10).toFixed(1)} см · Перед: ${(frontW / 10).toFixed(1)} см · Вытачки суммарно: ${(totalDartMm / 10).toFixed(1)} см`,
        `Припуски (Clipper2): ${allowanceMm > 0 ? `${allowanceMm} мм` : 'без припусков'}`,
      ];
    } else if (blockType === 'circle_skirt') {
      const lenMm = Math.max(300, 620 + lengthDeltaCm * 10);
      const rHalfMm = ((waistCm + easeCm) / Math.PI) * 10;
      const rOuterMm = rHalfMm + lenMm;

      // Quarter-circle panel (cut 2 on fold for half-circle)
      const cmds: PathCommand[] = [
        { type: 'M', x: rHalfMm, y: 0 },
        { type: 'L', x: rOuterMm, y: 0 },
        {
          type: 'C',
          cp1x: rOuterMm,
          cp1y: rOuterMm * 0.552,
          cp2x: rOuterMm * 0.552,
          cp2y: rOuterMm,
          x: 0,
          y: rOuterMm,
        },
        { type: 'L', x: 0, y: rHalfMm },
        {
          type: 'C',
          cp1x: rHalfMm * 0.552,
          cp1y: rHalfMm,
          cp2x: rHalfMm,
          cp2y: rHalfMm * 0.552,
          x: rHalfMm,
          y: 0,
        },
        { type: 'Z' },
      ];
      paths.push({
        id: 'circle-main',
        layerId: 'contour',
        pieceId: 'panel',
        role: 'contour',
        strokeColor: '#C85A3F',
        strokeWidthMm: 0.9,
        closed: true,
        commands: cmds,
      });

      if (allowanceMm > 0) {
        offsetClosedPathMm(cmds, allowanceMm).forEach((off, j) => {
          paths.push({
            id: `circle-sa-${j}`,
            layerId: 'allowance',
            pieceId: 'panel',
            role: 'seam_allowance',
            strokeColor: '#4B6B58',
            strokeWidthMm: 0.6,
            dashed: true,
            closed: true,
            commands: off,
          });
        });
      }

      pieces.push({
        id: 'panel',
        name: 'Half-Circle (1/2)',
        labelPos: { x: rOuterMm * 0.35, y: rOuterMm * 0.55 },
      });
      widthMm = rOuterMm + allowanceMm * 2;
      heightMm = rOuterMm + allowanceMm * 2;
      title = 'Юбка-полусолнце (мм)';
      summary = [
        `Радиус талии (полусолнце): ${(rHalfMm / 10).toFixed(1)} см · Длина: ${(lenMm / 10).toFixed(1)} см`,
        `Внешний радиус: ${(rOuterMm / 10).toFixed(1)} см`,
        `Припуски (Clipper2): ${allowanceMm > 0 ? `${allowanceMm} мм` : 'без припусков'}`,
      ];
    } else if (blockType === 'bodice_block') {
      // FITTED WOVEN BODICE BLOCK: waist shaping + bust dart + waist darts + set-in high-cap sleeve
      const easeBustMm = Math.max(4, easeCm) * 10;
      const easeWaistMm = Math.max(2, easeCm * 0.6) * 10;
      const easeHipsMm = Math.max(4, easeCm * 0.8) * 10;

      const quarterBust = (bustCm * 10 + easeBustMm) / 4;
      const dartRoomWaist = 24; // 2.4 cm absorbed by waist dart on each 1/4
      const quarterWaist = (waistCm * 10 + easeWaistMm) / 4 + dartRoomWaist;
      const quarterHips = (hipsCm * 10 + easeHipsMm) / 4;

      const waistY = backWaistMm; // ~412 mm
      const bodyLenMm = Math.max(420, backWaistMm + hipDepthMm * 0.72 + lengthDeltaCm * 10);
      const armMm = armholeDepthMm;

      // Neckline geometry
      const baseNeckW = bustCm * 0.75 + 10;
      const neckW = Math.max(55, Math.min(quarterBust - 30, baseNeckW + neckWidthDeltaMm));
      const baseFrontNeckD = necklineType === 'boat' ? 45 : necklineType === 'vneck' ? 145 : 85;
      const frontNeckD = Math.max(30, Math.min(armMm + 50, baseFrontNeckD + neckDepthDeltaMm));
      const backNeckD = Math.max(20, (necklineType === 'boat' ? 28 : 24) + neckDepthDeltaMm * 0.2);

      const frontNeckCmds: PathCommand[] =
        necklineType === 'vneck'
          ? [
              { type: 'M', x: 0, y: frontNeckD },
              { type: 'L', x: neckW, y: 0 },
            ]
          : [
              { type: 'M', x: 0, y: frontNeckD },
              {
                type: 'C',
                cp1x: neckW * (necklineType === 'boat' ? 0.65 : 0.58),
                cp1y: frontNeckD,
                cp2x: neckW,
                cp2y: frontNeckD * (necklineType === 'boat' ? 0.4 : 0.55),
                x: neckW,
                y: 0,
              },
            ];

      const backNeckCmds: PathCommand[] = [
        { type: 'M', x: 0, y: backNeckD },
        { type: 'Q', cpx: neckW * 0.7, cpy: backNeckD, x: neckW, y: 0 },
      ];

      const fullNeckMm =
        (computeCommandsLengthMm(frontNeckCmds) + computeCommandsLengthMm(backNeckCmds)) * 2;
      necklineArcCm = Number((fullNeckMm / 10).toFixed(1));

      // Front fitted bodice (with curved waist & hip side seam)
      const shoulderEndFront = quarterBust - 22;
      const frontCmds: PathCommand[] = [
        ...frontNeckCmds,
        { type: 'L', x: shoulderEndFront, y: 24 },
        {
          type: 'C',
          cp1x: shoulderEndFront - 18,
          cp1y: armMm * 0.55,
          cp2x: quarterBust - 24,
          cp2y: armMm,
          x: quarterBust,
          y: armMm,
        },
        {
          type: 'Q',
          cpx: quarterWaist,
          cpy: waistY,
          x: quarterWaist,
          y: waistY,
        },
        {
          type: 'Q',
          cpx: quarterHips,
          cpy: waistY + (bodyLenMm - waistY) * 0.55,
          x: quarterHips,
          y: bodyLenMm,
        },
        { type: 'L', x: 0, y: bodyLenMm },
        { type: 'Z' },
      ];

      // Back fitted bodice
      const bx = Math.max(quarterBust, quarterHips) + 65;
      const shoulderEndBack = quarterBust - 18;
      const backCmds: PathCommand[] = [
        { type: 'M', x: bx, y: backNeckD },
        { type: 'Q', cpx: bx + neckW * 0.7, cpy: backNeckD, x: bx + neckW, y: 0 },
        { type: 'L', x: bx + shoulderEndBack, y: 20 },
        {
          type: 'C',
          cp1x: bx + shoulderEndBack - 10,
          cp1y: armMm * 0.55,
          cp2x: bx + quarterBust - 18,
          cp2y: armMm,
          x: bx + quarterBust,
          y: armMm,
        },
        { type: 'L', x: bx + quarterWaist, y: waistY },
        {
          type: 'Q',
          cpx: bx + quarterHips,
          cpy: waistY + (bodyLenMm - waistY) * 0.55,
          x: bx + quarterHips,
          y: bodyLenMm,
        },
        { type: 'L', x: bx, y: bodyLenMm },
        { type: 'Z' },
      ];

      // Classic set-in sleeve (high S-shaped cap)
      const sx = bx + Math.max(quarterBust, quarterHips) + 65;
      const sleeveLenMm = Math.max(180, heightCm * 3.45 + sleeveDeltaCm * 10);
      const sleeveTopW = armMm * 1.42;
      const sleeveCuffW = 195;
      const capH = 145;
      const sleeveCmds: PathCommand[] = [
        { type: 'M', x: sx, y: capH },
        {
          type: 'C',
          cp1x: sx + sleeveTopW * 0.18,
          cp1y: capH * 0.9,
          cp2x: sx + sleeveTopW * 0.3,
          cp2y: 0,
          x: sx + sleeveTopW * 0.5,
          y: 0,
        },
        {
          type: 'C',
          cp1x: sx + sleeveTopW * 0.7,
          cp1y: 0,
          cp2x: sx + sleeveTopW * 0.82,
          cp2y: capH * 0.9,
          x: sx + sleeveTopW,
          y: capH,
        },
        { type: 'L', x: sx + sleeveTopW / 2 + sleeveCuffW / 2, y: sleeveLenMm },
        { type: 'L', x: sx + sleeveTopW / 2 - sleeveCuffW / 2, y: sleeveLenMm },
        { type: 'Z' },
      ];

      const mainPieces: [string, string, PathCommand[]][] = [
        ['front', 'Bodice Front (1/2)', frontCmds],
        ['back', 'Bodice Back (1/2)', backCmds],
        ['sleeve', 'Set-in Sleeve', sleeveCmds],
      ];

      for (const [pid, pname, cmds] of mainPieces) {
        paths.push({
          id: `bodice-${pid}`,
          layerId: 'contour',
          pieceId: pid,
          role: 'contour',
          strokeColor: '#C85A3F',
          strokeWidthMm: 0.9,
          closed: true,
          commands: cmds,
        });
        if (allowanceMm > 0) {
          offsetClosedPathMm(cmds, allowanceMm).forEach((off, j) => {
            paths.push({
              id: `bodice-sa-${pid}-${j}`,
              layerId: 'allowance',
              pieceId: pid,
              role: 'seam_allowance',
              strokeColor: '#4B6B58',
              strokeWidthMm: 0.6,
              dashed: true,
              closed: true,
              commands: off,
            });
          });
        }
        pieces.push({
          id: pid,
          name: pname,
          labelPos: {
            x: pid === 'front' ? 18 : pid === 'back' ? bx + 18 : sx + sleeveTopW * 0.25,
            y: bodyLenMm * 0.86,
          },
        });
      }

      // Bust dart (side seam -> bust apex) + Front & Back waist darts + Waistline guide!
      const apexX = Math.max(70, bustCm * 0.95);
      const apexY = armMm + 38;
      const frontDartX = apexX;
      const backDartX = bx + quarterWaist * 0.44;
      const dartHalfW = 12;

      paths.push({
        id: 'bodice-darts',
        layerId: 'guides',
        pieceId: 'front',
        role: 'guide',
        strokeColor: '#1F1D1B',
        strokeWidthMm: 0.65,
        dashed: false,
        closed: false,
        commands: [
          // Side bust dart on front
          { type: 'M', x: quarterBust - 4, y: apexY - 14 },
          { type: 'L', x: apexX, y: apexY },
          { type: 'L', x: quarterBust - 8, y: apexY + 18 },
          // Front waist dart diamond
          { type: 'M', x: frontDartX, y: apexY + 25 },
          { type: 'L', x: frontDartX + dartHalfW, y: waistY },
          { type: 'L', x: frontDartX, y: Math.min(bodyLenMm - 20, waistY + 115) },
          { type: 'L', x: frontDartX - dartHalfW, y: waistY },
          { type: 'L', x: frontDartX, y: apexY + 25 },
          // Back waist dart diamond
          { type: 'M', x: backDartX, y: armMm + 25 },
          { type: 'L', x: backDartX + dartHalfW, y: waistY },
          { type: 'L', x: backDartX, y: Math.min(bodyLenMm - 20, waistY + 125) },
          { type: 'L', x: backDartX - dartHalfW, y: waistY },
          { type: 'L', x: backDartX, y: armMm + 25 },
        ],
      });

      // Waistline reference guide
      paths.push({
        id: 'bodice-waist-guide',
        layerId: 'guides',
        pieceId: 'front',
        role: 'guide',
        strokeColor: '#6E675F',
        strokeWidthMm: 0.45,
        dashed: true,
        closed: false,
        commands: [
          { type: 'M', x: 0, y: waistY },
          { type: 'L', x: quarterWaist, y: waistY },
          { type: 'M', x: bx, y: waistY },
          { type: 'L', x: bx + quarterWaist, y: waistY },
        ],
      });

      widthMm = sx + sleeveTopW + allowanceMm * 2;
      heightMm = Math.max(bodyLenMm, sleeveLenMm) + allowanceMm * 2;
      title = 'Базовая основа лифа с вытачками (мм)';
      summary = [
        `Приталенный крой: ОГ +${easeCm} см · Талия с вытачками 2.4 см · Нагрудная вытачка на полочке`,
        `Длина спинки до талии: ${(waistY / 10).toFixed(1)} см · Длина изделия: ${(bodyLenMm / 10).toFixed(1)} см`,
        `Втачной рукав (высокий окат 14.5 см): длина ${(sleeveLenMm / 10).toFixed(1)} см`,
        `Горловина (${necklineType === 'vneck' ? 'V-вырез' : necklineType === 'boat' ? 'лодочка' : 'круглая'}): дуга ${necklineArcCm} см`,
        `Припуски (Clipper2): ${allowanceMm > 0 ? `${allowanceMm} мм` : 'без припусков'}`,
      ];
    } else {
      // OVERSIZED DROP-SHOULDER SWEATSHIRT BLOCK (knit / fleece) + Ribbing Neckband, Cuffs & Waistband!
      const totalEaseMm = Math.max(14, easeCm + 12) * 10;
      const quarterW = (bustCm * 10 + totalEaseMm) / 4;
      const bodyLenMm = Math.max(400, 620 + lengthDeltaCm * 10);
      const armMm = armholeDepthMm + 48; // deep relaxed armhole
      const dropShoulderExt = 38; // extended dropped shoulder line

      // Neckline geometry
      const baseNeckW = bustCm * 0.78 + 12;
      const neckW = Math.max(58, Math.min(quarterW - 35, baseNeckW + neckWidthDeltaMm));
      const baseFrontNeckD = necklineType === 'boat' ? 45 : necklineType === 'vneck' ? 140 : 82;
      const frontNeckD = Math.max(30, Math.min(armMm + 40, baseFrontNeckD + neckDepthDeltaMm));
      const backNeckD = Math.max(20, (necklineType === 'boat' ? 28 : 26) + neckDepthDeltaMm * 0.2);

      const frontNeckCmds: PathCommand[] =
        necklineType === 'vneck'
          ? [
              { type: 'M', x: 0, y: frontNeckD },
              { type: 'L', x: neckW, y: 0 },
            ]
          : [
              { type: 'M', x: 0, y: frontNeckD },
              {
                type: 'C',
                cp1x: neckW * (necklineType === 'boat' ? 0.65 : 0.58),
                cp1y: frontNeckD,
                cp2x: neckW,
                cp2y: frontNeckD * (necklineType === 'boat' ? 0.4 : 0.55),
                x: neckW,
                y: 0,
              },
            ];

      const backNeckCmds: PathCommand[] = [
        { type: 'M', x: 0, y: backNeckD },
        { type: 'Q', cpx: neckW * 0.7, cpy: backNeckD, x: neckW, y: 0 },
      ];

      const fullNeckMm =
        (computeCommandsLengthMm(frontNeckCmds) + computeCommandsLengthMm(backNeckCmds)) * 2;
      necklineArcCm = Number((fullNeckMm / 10).toFixed(1));

      // Front drop-shoulder straight oversized body (no darts!)
      const frontCmds: PathCommand[] = [
        ...frontNeckCmds,
        { type: 'L', x: quarterW + dropShoulderExt, y: 46 },
        {
          type: 'Q',
          cpx: quarterW + 6,
          cpy: armMm * 0.72,
          x: quarterW,
          y: armMm,
        },
        { type: 'L', x: quarterW, y: bodyLenMm },
        { type: 'L', x: 0, y: bodyLenMm },
        { type: 'Z' },
      ];

      // Back drop-shoulder straight oversized body
      const bx = quarterW + dropShoulderExt + 55;
      const backCmds: PathCommand[] = [
        { type: 'M', x: bx, y: backNeckD },
        { type: 'Q', cpx: bx + neckW * 0.7, cpy: backNeckD, x: bx + neckW, y: 0 },
        { type: 'L', x: bx + quarterW + dropShoulderExt, y: 44 },
        {
          type: 'Q',
          cpx: bx + quarterW + 6,
          cpy: armMm * 0.72,
          x: bx + quarterW,
          y: armMm,
        },
        { type: 'L', x: bx + quarterW, y: bodyLenMm },
        { type: 'L', x: bx, y: bodyLenMm },
        { type: 'Z' },
      ];

      // Wide low-cap drop-shoulder sleeve
      const sx = bx + quarterW + dropShoulderExt + 55;
      const sleeveLenMm = Math.max(180, heightCm * 3.15 + sleeveDeltaCm * 10);
      const sleeveTopW = armMm * 1.72;
      const sleeveCuffW = 215;
      const capH = 52;
      const sleeveCmds: PathCommand[] = [
        { type: 'M', x: sx, y: capH },
        {
          type: 'Q',
          cpx: sx + sleeveTopW * 0.5,
          cpy: -capH * 0.35,
          x: sx + sleeveTopW,
          y: capH,
        },
        { type: 'L', x: sx + sleeveTopW / 2 + sleeveCuffW / 2, y: sleeveLenMm },
        { type: 'L', x: sx + sleeveTopW / 2 - sleeveCuffW / 2, y: sleeveLenMm },
        { type: 'Z' },
      ];

      // Separate Ribbing (Кашкорсе) pieces below the body!
      const ribY = Math.max(bodyLenMm, sleeveLenMm) + 55;
      const neckbandW = Math.round(fullNeckMm * 0.8);
      const neckbandH = 48;
      const waistbandW = Math.round(quarterW * 2 * 0.86); // 1/2 waistband on fold
      const waistbandH = 110;
      const cuffW = Math.round(sleeveCuffW * 0.82);
      const cuffH = 110;

      const makeRect = (x: number, y: number, w: number, h: number): PathCommand[] => [
        { type: 'M', x, y },
        { type: 'L', x: x + w, y },
        { type: 'L', x: x + w, y: y + h },
        { type: 'L', x, y: y + h },
        { type: 'Z' },
      ];

      const neckbandCmds = makeRect(0, ribY, neckbandW, neckbandH);
      const cuffCmds = makeRect(neckbandW + 45, ribY, cuffW, cuffH);
      const waistbandCmds = makeRect(0, ribY + neckbandH + 35, waistbandW, waistbandH);

      const mainPieces: [string, string, PathCommand[], { x: number; y: number }][] = [
        ['front', 'Sweat Front (1/2)', frontCmds, { x: 20, y: bodyLenMm * 0.55 }],
        ['back', 'Sweat Back (1/2)', backCmds, { x: bx + 20, y: bodyLenMm * 0.55 }],
        ['sleeve', 'Drop Sleeve', sleeveCmds, { x: sx + sleeveTopW * 0.3, y: sleeveLenMm * 0.5 }],
        ['neckband', `Rib Neck ${(neckbandW / 10).toFixed(1)}cm`, neckbandCmds, { x: 10, y: ribY + 30 }],
        ['cuff', `Rib Cuff x2 (${(cuffW / 10).toFixed(1)}cm)`, cuffCmds, { x: neckbandW + 55, y: ribY + 60 }],
        ['waistband', `Rib Hem 1/2 (${(waistbandW / 10).toFixed(1)}cm)`, waistbandCmds, { x: 10, y: ribY + neckbandH + 95 }],
      ];

      for (const [pid, pname, cmds, labelPos] of mainPieces) {
        const isRib = pid === 'neckband' || pid === 'cuff' || pid === 'waistband';
        paths.push({
          id: `sweat-${pid}`,
          layerId: 'contour',
          pieceId: pid,
          role: 'contour',
          strokeColor: isRib ? '#2563EB' : '#C85A3F',
          strokeWidthMm: 0.9,
          closed: true,
          commands: cmds,
        });
        if (allowanceMm > 0) {
          offsetClosedPathMm(cmds, allowanceMm).forEach((off, j) => {
            paths.push({
              id: `sweat-sa-${pid}-${j}`,
              layerId: 'allowance',
              pieceId: pid,
              role: 'seam_allowance',
              strokeColor: '#4B6B58',
              strokeWidthMm: 0.6,
              dashed: true,
              closed: true,
              commands: off,
            });
          });
        }
        pieces.push({ id: pid, name: pname, labelPos });
      }

      widthMm = Math.max(sx + sleeveTopW, neckbandW + 45 + cuffW, waistbandW) + allowanceMm * 2;
      heightMm = ribY + neckbandH + 35 + waistbandH + allowanceMm * 2;
      title = 'Базовый свитшот оверсайз + кашкорсе (мм)';
      summary = [
        `Свободный прямой крой со спущенным плечом (+${(dropShoulderExt / 10).toFixed(1)} см), без вытачек`,
        `Длина изделия: ${(bodyLenMm / 10).toFixed(1)} см · Широкий рукав (низкий окат 5.2 см): ${(sleeveLenMm / 10).toFixed(1)} см`,
        `Кашкорсе (синие детали): бейка ${(neckbandW / 10).toFixed(1)}×4.8 см · манжеты ×2 ${(cuffW / 10).toFixed(1)}×11 см · пояс низа (1/2) ${(waistbandW / 10).toFixed(1)}×11 см`,
        `Припуски под оверлок (Clipper2): ${allowanceMm > 0 ? `${allowanceMm} мм` : 'без припусков'}`,
      ];
    }

    const doc: PatternDocument = {
      id: `doc-${blockType}`,
      title,
      units: 'mm',
      widthMm,
      heightMm,
      layers,
      pieces,
      paths,
    };

    return { doc, title, summary, necklineArcCm };
  }, [
    blockType,
    heightCm,
    bustCm,
    waistCm,
    hipsCm,
    lengthDeltaCm,
    sleeveDeltaCm,
    easeCm,
    allowanceMm,
    necklineType,
    neckWidthDeltaMm,
    neckDepthDeltaMm,
  ]);

  const svgMarkup = useMemo(() => patternDocumentToSvgString(built.doc), [built.doc]);

  const handleExportToProjectorOrA4 = async (openPrint: boolean) => {
    setExporting(true);
    try {
      const pdfBytes = await exportPatternDocumentToPdf(built.doc);
      onOpenPdfInProjector(`${built.title}.pdf`, pdfBytes, openPrint);
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bulavka-${blockType}-${bustCm}-${waistCm}-${hipsCm}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const hasNeckline = blockType === 'bodice_block' || blockType === 'sweatshirt_block';

  return (
    <div className="space-y-4">
      <div className="bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[#6E675F] mb-2">
            1. Базовая основа (векторное ядро 1:1 в миллиметрах)
          </label>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                ['bodice_block', 'Основа лифа'],
                ['sweatshirt_block', 'Базовый свитшот'],
                ['straight_skirt', 'Прямая юбка'],
                ['circle_skirt', 'Юбка-солнце'],
              ] as [BaseBlockType, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setBlockType(key)}
                className={`py-2.5 px-3 rounded-xl text-xs font-semibold border transition ${
                  blockType === key
                    ? 'bg-[#C85A3F] text-white border-[#C85A3F]'
                    : 'bg-[#FAF8F5] text-[#3F3A35] border-[#EAE4DC] hover:border-[#C85A3F]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Node Editor: Neckline */}
        {hasNeckline && (
          <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#1F1D1B]">
                Редактор узла: Горловина / Ворот
              </span>
              {built.necklineArcCm !== null && (
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#4B6B58]/15 text-[#2E4839]">
                  Дуга: {built.necklineArcCm} см · Бейка: {(built.necklineArcCm * 0.8).toFixed(1)} см
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['round', 'Круглый'],
                  ['vneck', 'V-образный'],
                  ['boat', 'Лодочка'],
                ] as [NecklineType, string][]
              ).map(([nt, lbl]) => (
                <button
                  key={nt}
                  type="button"
                  onClick={() => setNecklineType(nt)}
                  className={`py-1.5 rounded-lg text-xs font-medium border transition ${
                    necklineType === nt
                      ? 'bg-[#1F1D1B] text-white border-[#1F1D1B]'
                      : 'bg-white text-[#4A453F] border-[#DDD5C9]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="flex justify-between mb-1">
                  <span>Ширина горловины</span>
                  <span className="font-mono font-bold text-[#C85A3F]">
                    {neckWidthDeltaMm >= 0 ? `+${neckWidthDeltaMm}` : neckWidthDeltaMm} мм
                  </span>
                </div>
                <input
                  type="range"
                  min="-20"
                  max="40"
                  step="2"
                  value={neckWidthDeltaMm}
                  onChange={(e) => setNeckWidthDeltaMm(Number(e.target.value))}
                  className="w-full accent-[#C85A3F]"
                />
              </div>
              <div>
                <div className="flex justify-between mb-1">
                  <span>Глубина горловины</span>
                  <span className="font-mono font-bold text-[#4B6B58]">
                    {neckDepthDeltaMm >= 0 ? `+${neckDepthDeltaMm}` : neckDepthDeltaMm} мм
                  </span>
                </div>
                <input
                  type="range"
                  min="-15"
                  max="80"
                  step="2"
                  value={neckDepthDeltaMm}
                  onChange={(e) => setNeckDepthDeltaMm(Number(e.target.value))}
                  className="w-full accent-[#4B6B58]"
                />
              </div>
            </div>
          </div>
        )}

        {/* Independent Length, Sleeve & Seam Allowances */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <div className="flex justify-between mb-1">
              <span className="font-medium text-[#4A453F]">Длина изделия</span>
              <span className="font-mono font-bold text-[#1F1D1B]">
                {lengthDeltaCm >= 0 ? `+${lengthDeltaCm}` : lengthDeltaCm} см
              </span>
            </div>
            <input
              type="range"
              min="-15"
              max="25"
              step="1"
              value={lengthDeltaCm}
              onChange={(e) => setLengthDeltaCm(Number(e.target.value))}
              className="w-full accent-[#1F1D1B]"
            />
          </div>

          {hasNeckline ? (
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#4A453F]">Длина рукава</span>
                <span className="font-mono font-bold text-[#1F1D1B]">
                  {sleeveDeltaCm >= 0 ? `+${sleeveDeltaCm}` : sleeveDeltaCm} см
                </span>
              </div>
              <input
                type="range"
                min="-20"
                max="15"
                step="1"
                value={sleeveDeltaCm}
                onChange={(e) => setSleeveDeltaCm(Number(e.target.value))}
                className="w-full accent-[#1F1D1B]"
              />
            </div>
          ) : (
            <div>
              <div className="flex justify-between mb-1">
                <span className="font-medium text-[#4A453F]">Свобода облегания</span>
                <span className="font-mono font-bold text-[#1F1D1B]">+{easeCm} см</span>
              </div>
              <input
                type="range"
                min="0"
                max="16"
                step="1"
                value={easeCm}
                onChange={(e) => setEaseCm(Number(e.target.value))}
                className="w-full accent-[#1F1D1B]"
              />
            </div>
          )}

          <div>
            <label className="block font-medium text-[#4A453F] mb-1">Припуски (Clipper2)</label>
            <div className="grid grid-cols-4 gap-1">
              {[0, 7, 10, 15].map((mm) => (
                <button
                  key={mm}
                  type="button"
                  onClick={() => setAllowanceMm(mm)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold border transition ${
                    allowanceMm === mm
                      ? 'bg-[#4B6B58] text-white border-[#4B6B58]'
                      : 'bg-[#FAF8F5] text-[#4A453F] border-[#DDD5C9]'
                  }`}
                >
                  {mm === 0 ? 'Нет' : `${mm}мм`}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Preview + Export Bridge */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-[#EAE4DC] rounded-2xl p-4 flex items-center justify-center overflow-hidden">
          <div
            className="w-full max-h-[340px] flex items-center justify-center [&>svg]:max-h-[320px] [&>svg]:w-auto"
            dangerouslySetInnerHTML={{ __html: svgMarkup }}
          />
        </div>

        <div className="lg:col-span-5 bg-white border border-[#EAE4DC] rounded-2xl p-4 space-y-3 flex flex-col justify-between">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#C85A3F] uppercase">
                <Ruler className="w-4 h-4" /> Расчёт 1:1 (мм)
              </span>
              <button
                type="button"
                onClick={() => setMeasurements(measurements)}
                className="text-[11px] text-[#6E675F] underline"
              >
                Изменить мерки
              </button>
            </div>
            <h3 className="text-base font-bold text-[#1F1D1B]">{built.title}</h3>
            <ul className="space-y-1.5 text-xs text-[#3F3A35] list-disc pl-4">
              {built.summary.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <div className="space-y-2 pt-2">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExportToProjectorOrA4(false)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-xs font-medium hover:bg-[#B24D34] disabled:opacity-60 transition"
              >
                <Projector className="w-4 h-4" />
                В Проектор 1:1
              </button>
              <button
                type="button"
                disabled={exporting}
                onClick={() => handleExportToProjectorOrA4(true)}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4B6B58] text-white text-xs font-medium hover:bg-[#3C5848] disabled:opacity-60 transition"
              >
                <Printer className="w-4 h-4" />
                Нарезать на A4
              </button>
            </div>

            {onOpenInVectorEditor && (
              <button
                type="button"
                onClick={() => onOpenInVectorEditor(built.doc)}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 transition"
              >
                <Sliders className="w-4 h-4" />
                Открыть в векторном редакторе (править узлы)
              </button>
            )}

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleDownloadSvg}
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium hover:border-[#C85A3F] transition"
              >
                <Download className="w-3.5 h-3.5" />
                SVG
              </button>
              <button
                type="button"
                onClick={() => {
                  const dxf = patternDocumentToDxfString(built.doc);
                  const blob = new Blob([dxf], { type: 'application/dxf' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `bulavka-${blockType}.dxf`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl border border-[#DDD5C9] text-[#1F1D1B] text-xs font-medium hover:border-[#C85A3F] transition"
              >
                <Download className="w-3.5 h-3.5" />
                DXF
              </button>
              <button
                type="button"
                onClick={() =>
                  onSaveToProjects(
                    built.title,
                    built.summary.join('\n'),
                    `ОГ ${bustCm} / ОТ ${waistCm} / ОБ ${hipsCm} · рост ${heightCm}`
                  )
                }
                className="inline-flex items-center justify-center gap-1 py-2 rounded-xl bg-[#1F1D1B] text-white text-xs font-medium hover:bg-[#36322F] transition"
              >
                <Scissors className="w-3.5 h-3.5" />
                В Проекты
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
