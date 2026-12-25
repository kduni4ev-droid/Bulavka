import type { FabricSpec } from '../types';

export const FABRIC_CATALOG: FabricSpec[] = [
  {
    id: 'kulirka',
    name: 'Кулирка (хлопок с лайкрой)',
    group: 'knit',
    groupLabel: 'Трикотаж',
    stretch: 'высокая',
    weight: '160–190 г/м²',
    needleType: 'Stretch или Super Stretch',
    needleSize: '№75 / №80',
    threadType: 'Армированные №40–45 (в петлители можно текстурированные)',
    sewingSettings: {
      stitch: 'Узкий зигзаг (ширина 1–1.5 мм) или эластичная строчка',
      lengthMm: '2.5–3.0 мм',
      tension: 3.5,
      foot: 'Шагающая лапка (верхний транспортёр) или стандартная с уменьшенным давлением',
      presserPressure: 'Низкое (1–2)',
    },
    overlockSettings: {
      seamType: '4-ниточный стачивающе-обмёточный',
      leftNeedle: 4,
      rightNeedle: 4,
      upperLooper: 3.5,
      lowerLooper: 4,
      differential: '1.2–1.3 (чтобы не шла волна)',
      stitchLength: '2.5–3 мм',
      knifeWidth: 'Стандарт (5–6 мм)',
    },
    coverstitchSettings: {
      needles: '2 иглы ELx705 SUK №80',
      leftNeedle: 3.5,
      rightNeedle: 3.5,
      looper: 2,
      differential: '1.2–1.3',
      stitchLength: '3–3.5 мм',
    },
    vtoTip: 'Обязательная декатировка при 30–40°C (даёт усадку до 5–7%). Утюжить с паром без сильного растягивания.',
    proTip: 'Плечевые швы укрепляйте силиконовой лентой или полоской долевика, чтобы не вытянулись при носке.',
  },
  {
    id: 'futer-3',
    name: 'Футер 3-нитка (петля / начёс)',
    group: 'knit',
    groupLabel: 'Трикотаж',
    stretch: 'средняя',
    weight: '300–360 г/м²',
    needleType: 'Jersey или Stretch',
    needleSize: '№90 (на начёс можно №90–100)',
    threadType: 'Армированные полиэстер №40 (например, Gutermann Mara 100 / Dor Tak)',
    sewingSettings: {
      stitch: 'Прямая (для отстрочки) или тройной усиленный стежок',
      lengthMm: '3.0–3.5 мм',
      tension: 4,
      foot: 'Шагающая лапка (верхний транспортёр)',
      presserPressure: 'Средне-низкое (2)',
    },
    overlockSettings: {
      seamType: '4-ниточный стачивающе-обмёточный',
      leftNeedle: 4.5,
      rightNeedle: 4.5,
      upperLooper: 3.5,
      lowerLooper: 4.5,
      differential: '1.3–1.5',
      stitchLength: '3–3.5 мм',
      knifeWidth: '6–7 мм (чуть шире)',
    },
    coverstitchSettings: {
      needles: '2 иглы ELx705 SUK №90',
      leftNeedle: 4,
      rightNeedle: 4,
      looper: 2.5,
      differential: '1.3',
      stitchLength: '3.5–4 мм',
    },
    vtoTip: 'Утюжить с изнанки или через проутюжильник, не прижимая сильно утюг, чтобы не примять ворс и не оставить ласы.',
    proTip: 'На пересечениях швов (капюшон, манжеты) высекайте лишнюю толщину припусков и разводите их в разные стороны.',
  },
  {
    id: 'cotton-poplin',
    name: 'Хлопок / Поплин / Бязь',
    group: 'woven',
    groupLabel: 'Ткань (не тянется)',
    stretch: 'нет',
    weight: '110–150 г/м²',
    needleType: 'Universal',
    needleSize: '№80',
    threadType: 'Полиэстер №40–50',
    sewingSettings: {
      stitch: 'Прямая строчка',
      lengthMm: '2.5 мм',
      tension: 4,
      foot: 'Универсальная лапка',
      presserPressure: 'Стандартное (3)',
    },
    overlockSettings: {
      seamType: '3-ниточный обмёточный (после стачивания на машинке)',
      leftNeedle: 4,
      rightNeedle: 4,
      upperLooper: 4,
      lowerLooper: 4,
      differential: '1.0 (нейтральный)',
      stitchLength: '2.5–3 мм',
      knifeWidth: '5 мм',
    },
    coverstitchSettings: {
      needles: 'Обычно не используется на неэластичном хлопке',
      leftNeedle: 4,
      rightNeedle: 4,
      looper: 3,
      differential: '1.0',
      stitchLength: '3 мм',
    },
    vtoTip: 'Декатировка обязательна (усадка 3–5%). Хорошо переносит высокую температуру и пар.',
    proTip: 'Идеальная ткань для новичков: не скользит и отлично держит заутюжку швов.',
  },
  {
    id: 'linen',
    name: 'Лён / Полулён',
    group: 'woven',
    groupLabel: 'Ткань (не тянется)',
    stretch: 'нет',
    weight: '150–220 г/м²',
    needleType: 'Universal',
    needleSize: '№80–90',
    threadType: 'Полиэстер №40',
    sewingSettings: {
      stitch: 'Прямая строчка',
      lengthMm: '2.5–3.0 мм',
      tension: 4,
      foot: 'Универсальная лапка',
      presserPressure: 'Стандартное (3)',
    },
    overlockSettings: {
      seamType: '3-ниточный широкий обмёточный (лён сильно сыпется!)',
      leftNeedle: 4,
      rightNeedle: 4,
      upperLooper: 4,
      lowerLooper: 4,
      differential: '1.0',
      stitchLength: '3 мм',
      knifeWidth: '6–7 мм',
    },
    coverstitchSettings: {
      needles: 'Редко используется (предпочтительна двойная подгибка на машинке)',
      leftNeedle: 4,
      rightNeedle: 4,
      looper: 3,
      differential: '1.0',
      stitchLength: '3.5 мм',
    },
    vtoTip: 'Даёт сильную усадку (до 8–10%)! Стирайте перед раскроем при той температуре, при которой будете стирать изделие.',
    proTip: 'Закладывайте припуски не менее 1.5 см, иначе осыпающиеся нити льна вылезут из шва.',
  },
  {
    id: 'viscose-silk',
    name: 'Вискоза / Шёлк / Штапель',
    group: 'delicate',
    groupLabel: 'Деликатная ткань',
    stretch: 'нет',
    weight: '80–130 г/м²',
    needleType: 'Microtex (острая тонкая!)',
    needleSize: '№60 или №70',
    threadType: 'Тонкие нитки №50–60 (например, Madeira Aerofil 120 / Gutermann Sew-all)',
    sewingSettings: {
      stitch: 'Прямая строчка (часто — французский/бельевой шов)',
      lengthMm: '2.0–2.2 мм',
      tension: 3,
      foot: 'Универсальная (желательно прямострочная игольная пластина)',
      presserPressure: 'Низкое (1–2)',
    },
    overlockSettings: {
      seamType: '3-ниточный узкий или ролевый шов',
      leftNeedle: 3.5,
      rightNeedle: 3.5,
      upperLooper: 3.5,
      lowerLooper: 4,
      differential: '0.8–1.0 (слегка припосаживает, убирает сборку)',
      stitchLength: '2–2.5 мм',
      knifeWidth: '4–5 мм',
    },
    coverstitchSettings: {
      needles: 'Не рекомендуется (оставляет проколы)',
      leftNeedle: 3,
      rightNeedle: 3,
      looper: 2,
      differential: '1.0',
      stitchLength: '2.5 мм',
    },
    vtoTip: 'Вискоза садится в длину до 10%! Утюжить только с изнанки на режиме «Шёлк/Вискоза», без брызг воды (могут остаться разводы).',
    proTip: 'Если ткань зажёвывает в начале строчки, подложите под начало шва кусочек кальки и прострочите вместе с ней, потом оторвите.',
  },
  {
    id: 'denim',
    name: 'Джинса / Деним / Саржа',
    group: 'heavy',
    groupLabel: 'Плотная ткань',
    stretch: 'нет',
    weight: '280–420 г/м²',
    needleType: 'Jeans / Denim',
    needleSize: '№100 (для отстрочки толстой нитью — №110)',
    threadType: 'Армированные №40 (для отстрочки — №20–30 сверху, №40 в шпульку)',
    sewingSettings: {
      stitch: 'Прямая строчка',
      lengthMm: '3.0 мм (для декоративной отстрочки — 3.5–4.0 мм)',
      tension: 5,
      foot: 'Универсальная + пластина для прохождения утолщений',
      presserPressure: 'Высокое (3–4)',
    },
    overlockSettings: {
      seamType: '3-ниточный широкий обмёточный',
      leftNeedle: 4.5,
      rightNeedle: 4.5,
      upperLooper: 4,
      lowerLooper: 4.5,
      differential: '1.0',
      stitchLength: '3–3.5 мм',
      knifeWidth: '6–7 мм',
    },
    coverstitchSettings: {
      needles: 'Не используется',
      leftNeedle: 4,
      rightNeedle: 4,
      looper: 3,
      differential: '1.0',
      stitchLength: '3.5 мм',
    },
    vtoTip: 'Стирайте отдельно (линяет!). Утолщённые швы перед прострочкой можно аккуратно отбить деревянным молоточком через ткань.',
    proTip: 'Если используете толстую джинсовую нить №30 для отстрочки, ставьте её только сверху, а в шпульку намотайте обычную №40.',
  },
  {
    id: 'ecoleather',
    name: 'Экокожа / Замша на трикотаже',
    group: 'heavy',
    groupLabel: 'Плотная / Спецткань',
    stretch: 'средняя',
    weight: '250–350 г/м²',
    needleType: 'Super Stretch или Microtex (НЕ иглы Leather — они режут основу!)',
    needleSize: '№80–90',
    threadType: 'Полиэстер №40',
    sewingSettings: {
      stitch: 'Прямая строчка (без частых проколов!)',
      lengthMm: '3.5–4.0 мм',
      tension: 4,
      foot: 'Тефлоновая лапка или роликовая лапка (обязательно!)',
      presserPressure: 'Низкое (1–2)',
    },
    overlockSettings: {
      seamType: 'Оверлок обычно не требуется (края не осыпаются)',
      leftNeedle: 4,
      rightNeedle: 4,
      upperLooper: 4,
      lowerLooper: 4,
      differential: '1.0',
      stitchLength: '3.5 мм',
      knifeWidth: '6 мм',
    },
    coverstitchSettings: {
      needles: 'Не используется',
      leftNeedle: 4,
      rightNeedle: 4,
      looper: 3,
      differential: '1.0',
      stitchLength: '3.5 мм',
    },
    vtoTip: 'Не утюжить по лицу! Только тёплым утюгом с изнанки через хлопок, а припуски фиксировать двусторонним скотчем для кожи.',
    proTip: 'Не скалывайте экокожу булавками в видимых местах — дырки останутся навсегда. Используйте швейные зажимы (прищепки).',
  },
];

export function suggestGarments(fabricId: string, meters: number): string[] {
  const isKnit = fabricId === 'kulirka' || fabricId === 'futer-3';
  const isHeavy = fabricId === 'denim' || fabricId === 'ecoleather';

  if (meters < 0.7) {
    return isKnit
      ? ['Шапка / снуд', 'Детская футболка', 'Топ-бандо / нижнее бельё']
      : ['Косметичка / шоппер', 'Воротничок / манжеты', 'Резинки и аксессуары'];
  }
  if (meters < 1.3) {
    if (fabricId === 'futer-3') return ['Шорты', 'Детский свитшот', 'Жилет'];
    if (isKnit) return ['Футболка оверсайз', 'Лонгслив', 'Топ / майка'];
    if (isHeavy) return ['Юбка мини', 'Шорты', 'Жилет'];
    return ['Топ / блуза без рукавов', 'Юбка мини / карандаш', 'Шорты'];
  }
  if (meters < 2.0) {
    if (fabricId === 'futer-3') return ['Свитшот', 'Джоггеры', 'Худи (компактная раскладка)'];
    if (isKnit) return ['Платье-футболка', 'Лонгслив + шорты', 'Водолазка'];
    if (isHeavy) return ['Джинсы / брюки', 'Юбка миди', 'Куртка-рубашка'];
    return ['Рубашка / блуза с рукавом', 'Юбка миди', 'Лёгкое платье до колена'];
  }
  if (fabricId === 'futer-3') return ['Костюм (худи + джоггеры)', 'Платье-худи миди', 'Бомбер оверсайз'];
  if (isKnit) return ['Трикотажное платье макси', 'Пижамный комплект', 'Две футболки + лонгслив'];
  if (isHeavy) return ['Комбинезон', 'Джинсовая куртка + юбка', 'Брюки палаццо'];
  return ['Платье миди/макси', 'Брючный костюм', 'Сарафан с пышной юбкой'];
}
