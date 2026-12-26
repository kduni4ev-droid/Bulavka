export interface FitRiskAssessment {
  level: 'safe' | 'warn' | 'danger';
  label: string;
  classes: string;
}

export function getFitRiskAssessment(scaleX: number, scaleY: number): FitRiskAssessment {
  const maxDev = Math.max(Math.abs(scaleX - 100), Math.abs(scaleY - 100));
  if (maxDev <= 4) {
    return {
      level: 'safe',
      label: 'Безопасная микрокоррекция (пройма и пропорции сохраняются)',
      classes: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    };
  }
  if (maxDev <= 7) {
    return {
      level: 'warn',
      label: 'Внимание: могут слегка сместиться пройма и горловина',
      classes: 'bg-amber-50 border-amber-200 text-amber-950',
    };
  }
  return {
    level: 'danger',
    label: 'Высокое искажение: лучше выбрать соседний размер в слоях PDF или использовать «Разрежь и раздвинь» в редакторе',
    classes: 'bg-rose-50 border-rose-200 text-rose-900',
  };
}
