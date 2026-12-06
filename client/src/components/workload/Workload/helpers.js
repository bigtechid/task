import { format } from 'date-fns';
import { id as idLocale } from 'date-fns/locale';

export const DEFAULT_DUE_HOUR = 17;

export const DONE_LIST_NAME_REGEX = /^(done|selesai|complete|completed|finish|finished)\b/i;

const PROJECT_COLORS = [
  '#2185d0',
  '#21ba45',
  '#f2711c',
  '#a333c8',
  '#00b5ad',
  '#e03997',
  '#6435c9',
  '#b5cc18',
  '#a5673f',
  '#db2828',
  '#fbbd08',
  '#767676',
];

export const getProjectColor = (projectId) => {
  let hash = 0;
  for (let i = 0; i < projectId.length; i += 1) {
    hash = (hash * 31 + projectId.charCodeAt(i)) % 100003;
  }
  return PROJECT_COLORS[hash % PROJECT_COLORS.length];
};

export const toDayKey = (date) => format(date, 'yyyy-MM-dd');

export const fromDayKey = (key) => {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
};

export const formatDue = (date) => format(date, 'EEE, d MMM yyyy HH:mm', { locale: idLocale });

export const getInitials = (name) =>
  (name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
