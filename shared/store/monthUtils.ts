export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** Today's local date as 'YYYY-MM-DD'. */
export function currentDate(): string {
  const now = new Date();
  return `${currentMonth()}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Shifts a 'YYYY-MM' string by `delta` months, correctly rolling over year boundaries. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const MONTH_NAMES_RU = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
];

export function formatMonthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return `${MONTH_NAMES_RU[m - 1]} ${y}`;
}

const MONTH_NAMES_DATIVE_RU = [
  'январю',
  'февралю',
  'марту',
  'апрелю',
  'маю',
  'июню',
  'июлю',
  'августу',
  'сентябрю',
  'октябрю',
  'ноябрю',
  'декабрю',
];

/** «на декабрь» takes the accusative, which for month names is the lowercase nominative; «к ноябрю» the dative. */
export function formatMonthName(month: string, grammaticalCase: 'accusative' | 'dative'): string {
  const m = Number(month.split('-')[1]) - 1;
  return grammaticalCase === 'dative' ? MONTH_NAMES_DATIVE_RU[m] : MONTH_NAMES_RU[m].toLowerCase();
}

const MONTH_NAMES_GENITIVE_RU = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
];

/** 'YYYY-MM-DD' → «18 декабря». */
export function formatDayLabel(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTH_NAMES_GENITIVE_RU[m - 1]}`;
}
