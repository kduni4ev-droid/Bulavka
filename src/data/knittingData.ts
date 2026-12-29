import type { YarnWeight } from '../types/knitting';

export interface YarnWeightSpec {
  id: YarnWeight;
  label: string;
  metersPer100g: string;
  needleMm: string;
  hookMm: string;
  gauge10cm: string;
  usageMeters: {
    hat: string;
    scarf: string;
    socks: string;
    sweaterM: string;
    blanket: string;
  };
}

export const YARN_WEIGHT_SPECS: YarnWeightSpec[] = [
  {
    id: 'fingering',
    label: 'Тонкая / Носочная (Fingering / Lace)',
    metersPer100g: '350 – 500 м / 100 г',
    needleMm: '2.0 – 3.25 мм',
    hookMm: '2.0 – 3.0 мм',
    gauge10cm: '27 – 32 петли',
    usageMeters: {
      hat: '180 – 250 м',
      scarf: '450 – 650 м',
      socks: '350 – 420 м',
      sweaterM: '1400 – 1800 м',
      blanket: '2200 – 3000 м',
    },
  },
  {
    id: 'dk',
    label: 'Средне-тонкая (DK / Sport)',
    metersPer100g: '220 – 320 м / 100 г',
    needleMm: '3.5 – 4.5 мм',
    hookMm: '3.5 – 4.5 мм',
    gauge10cm: '21 – 24 петли',
    usageMeters: {
      hat: '140 – 200 м',
      scarf: '350 – 500 м',
      socks: '260 – 320 м',
      sweaterM: '1100 – 1450 м',
      blanket: '1700 – 2400 м',
    },
  },
  {
    id: 'worsted',
    label: 'Средняя (Worsted / Aran)',
    metersPer100g: '140 – 210 м / 100 г',
    needleMm: '4.5 – 5.5 мм',
    hookMm: '4.5 – 6.0 мм',
    gauge10cm: '16 – 20 петель',
    usageMeters: {
      hat: '110 – 160 м',
      scarf: '280 – 420 м',
      socks: '200 – 260 м',
      sweaterM: '900 – 1250 м',
      blanket: '1300 – 1900 м',
    },
  },
  {
    id: 'bulky',
    label: 'Толстая (Bulky / Super Bulky)',
    metersPer100g: '60 – 130 м / 100 г',
    needleMm: '6.0 – 10.0 мм',
    hookMm: '6.5 – 10.0 мм',
    gauge10cm: '9 – 15 петель',
    usageMeters: {
      hat: '75 – 110 м',
      scarf: '180 – 280 м',
      socks: '130 – 180 м',
      sweaterM: '600 – 850 м',
      blanket: '900 – 1400 м',
    },
  },
];

export interface YarnFiberSpec {
  id: string;
  name: string;
  bestFor: string;
  needlesTip: string;
  careTip: string;
}

export const YARN_FIBER_SPECS: YarnFiberSpec[] = [
  {
    id: 'merino',
    name: '100% Меринос',
    bestFor: 'Шапки, свитеры, детское, шарфы — мягкий, не колется, держит резинку.',
    needlesTip: 'Гладкие металлические или деревянные спицы. После ВТО полотно часто вытягивается в длину на 5–10%!',
    careTip: 'Ручная стирка 30°C со средством для шерсти, сушить строго горизонтально.',
  },
  {
    id: 'mohair',
    name: 'Мохер на шёлке / Кид-мохер',
    bestFor: 'Паутинки, шали, пушистые кардиганы, подмот к основной нити.',
    needlesTip: 'Спицы на 1.5–2 мм толще самой нити для воздушного полотна (обычно 4–6 мм).',
    careTip: 'Очень бережная ручная стирка, не выкручивать, сушить в расправленном виде.',
  },
  {
    id: 'alpaca',
    name: 'Альпака / Бэби-альпака',
    bestFor: 'Тёплые свитеры, кардиганы, варежки, шали — в 3 раза теплее овечьей шерсти.',
    needlesTip: 'Деревянные/бамбуковые спицы (нить скользкая). Слабо держит резинку — лучше вязать плотнее.',
    careTip: 'Холодная вода, минимум трения, горизонтальная сушка.',
  },
  {
    id: 'sock_wool',
    name: 'Носочная (75% шерсть / 25% полиамид)',
    bestFor: 'Износостойкие носки, митенки, гетры, тонкие кардиганы.',
    needlesTip: 'Спицы 2.25–2.75 мм для плотного полотна, чтобы пятка не протиралась.',
    careTip: 'Обычно Superwash — допускает деликатную машинную стирку 30°C.',
  },
  {
    id: 'cotton',
    name: '100% Хлопок / Мерсеризованный хлопок',
    bestFor: 'Летние топы, авоськи, игрушки амигуруми, детские пледы, салфетки.',
    needlesTip: 'Неэластичен — не держит резинку, выбирайте ажуры, платочную вязку или крючок.',
    careTip: 'Стирка 30–40°C, тяжёлые изделия сушить горизонтально, чтобы не вытянулись.',
  },
  {
    id: 'wool_blend',
    name: 'Полушерсть (50% шерсть / 50% акрил)',
    bestFor: 'Повседневные свитеры, шапки, пледы, шарфы — практичная и недорогая.',
    needlesTip: 'Универсальна для любых спиц и крючка, хорошо держит косы и араны.',
    careTip: 'Деликатная стирка 30°C, не отпаривать горячим утюгом (акрил «убивается» паром).',
  },
  {
    id: 'plush',
    name: 'Плюшевая / Велюровая (Himalaya Dolphin и др.)',
    bestFor: 'Мягкие игрушки, детские пледы, домашние тапочки.',
    needlesTip: 'Крючок 4–5 мм. Не распускайте много раз — плюш осыпается с основы.',
    careTip: 'Деликатная стирка 30°C, не гладить.',
  },
  {
    id: 'tshirt_yarn',
    name: 'Трикотажная пряжа / Шнур',
    bestFor: 'Корзинки, сумки, коврики, пуфы, тапочки.',
    needlesTip: 'Крючок 7–10 мм для плотных стенок корзинок.',
    careTip: 'Стирка 30°C, сушить на форме (например, на банке/коробке).',
  },
];

export const DEFAULT_KNITTING_STEPS = [
  'Связать контрольный образец 12×12 см',
  'Провести ВТО образца и измерить плотность в 10 см',
  'Рассчитать количество петель и рядов',
  'Набрать петли и связать резинку / край',
  'Связать основное полотно',
  'Закрыть петли, спрятать кончики и сшить детали',
  'Финальное ВТО и блокировка готового изделия',
];

export function suggestKnittingProjects(totalMeters: number, weight: YarnWeight): string[] {
  const res: string[] = [];
  if (totalMeters >= 80) res.push('Митенки / Повязка');
  if (totalMeters >= 140) res.push('Шапка');
  if (totalMeters >= 240) res.push('Снуд / Варежки');
  if (totalMeters >= 340) res.push(weight === 'fingering' ? 'Пара носков' : 'Шарф / Бактус');
  if (totalMeters >= 700) res.push('Жилет / Топ');
  if (totalMeters >= 1000) res.push('Свитер / Джемпер');
  if (totalMeters >= 1400) res.push('Кардиган / Плед');
  return res.length > 0 ? res : ['Игрушка / Образец / Аппликация'];
}
