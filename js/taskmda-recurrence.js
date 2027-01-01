/**
 * Tâches récurrentes : contrôle du rythme choisi, dates et description. `config` :
 * - `enabled` ; `frequency` : `weekly`, `monthly` ou `yearly` ; `interval` : toutes les N périodes ;
 * - `weekdays` (0 = dimanche), `monthDays` (1 à 31) ou `yearDates` (« MM-JJ »), selon le rythme ;
 * - `startDate` ; `endType` : `infinite`, `count` avec `endCount`, ou `until` avec `endDate`. Dates « AAAA-MM-JJ ».
 */
(function (global) {
  'use strict';

  const DAY = 86400000;
  const MAX_DAYS = { infinite: 5000, other: 200000 }; // jours parcourus au plus
  const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  const toTime = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
  const toYmd = (time) => new Date(time).toISOString().slice(0, 10);
  const isDate = (ymd) => /^\d{4}-\d{2}-\d{2}$/.test(ymd) && !Number.isNaN(toTime(ymd)) && toYmd(toTime(ymd)) === ymd;
  const isCount = (number) => Number.isInteger(number) && number >= 1;
  const isListOf = (list, test) => Array.isArray(list) && list.length > 0 && list.every(test);

  /** Le 31 d'un mois plus court est son dernier jour ; de même pour le 29 février. */
  const isDayOfMonth = (date, day) => date.getUTCDate() === Math.min(day, new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate());

  /** Pour chaque rythme : ses jours, leur contrôle, le nombre de périodes depuis le début, et si une date convient. */
  const FREQUENCIES = {
    weekly: {
      field: 'weekdays', days: 7, isDay: (day) => Number.isInteger(day) && day >= 0 && day <= 6,
      periods: (date, start) => Math.floor((date - start) / DAY / 7),
      matches: (date, day) => date.getUTCDay() === day
    },
    monthly: {
      field: 'monthDays', days: 31, isDay: (day) => Number.isInteger(day) && day >= 1 && day <= 31,
      periods: (date, start) => (date.getUTCFullYear() - start.getUTCFullYear()) * 12 + date.getUTCMonth() - start.getUTCMonth(),
      matches: isDayOfMonth
    },
    yearly: {
      field: 'yearDates', days: 366, isDay: (day) => /^\d{2}-\d{2}$/.test(day),
      periods: (date, start) => date.getUTCFullYear() - start.getUTCFullYear(),
      matches(date, monthDay) {
        const [month, day] = monthDay.split('-').map(Number);
        return month === date.getUTCMonth() + 1 && isDayOfMonth(date, day);
      }
    }
  };
  const getFrequency = ({ frequency }) => (Object.hasOwn(FREQUENCIES, frequency) ? FREQUENCIES[frequency] : null);

  function isValid(config) {
    const frequency = config && getFrequency(config);
    const isEndValid = { infinite: () => true, count: () => isCount(config.endCount), until: () => isDate(config.endDate) }[config?.endType];
    return Boolean(frequency && isCount(config.interval) && isListOf(config[frequency.field], frequency.isDay) && isDate(config.startDate) && isEndValid?.());
  }

  /** Jours à parcourir depuis le début pour trouver toutes les dates, ou assez d'entre elles. */
  function countDays({ endType, endCount, endDate, startDate, interval }, { days }) {
    if (endType === 'infinite') return MAX_DAYS.infinite;
    return Math.min(MAX_DAYS.other, endType === 'until' ? (toTime(endDate) - toTime(startDate)) / DAY + 1 : Math.max(1000, (endCount + 1) * interval * days));
  }

  function generateOccurrenceDates(config) {
    if (!config?.enabled || !isValid(config)) return [];
    const frequency = getFrequency(config);
    const start = new Date(toTime(config.startDate));
    const max = config.endType === 'count' ? config.endCount : Infinity;
    const found = [];
    for (let index = 0; index < countDays(config, frequency) && found.length < max; index += 1) {
      const date = new Date(start.getTime() + index * DAY);
      if (frequency.periods(date, start) % config.interval === 0 && config[frequency.field].some((day) => frequency.matches(date, day))) found.push(toYmd(date.getTime()));
    }
    return found;
  }

  /** Première date après `fromDate` ; `null` s'il n'y en a plus. */
  const getNextOccurrence = (fromDate, config) => generateOccurrenceDates(config).find((day) => day > fromDate) || null;

  /** Rythme proposé à l'ouverture : chaque lundi, sans fin. */
  const createDefaultConfig = () => ({
    enabled: false, frequency: 'weekly', interval: 1, weekdays: [1], monthDays: [1], yearDates: ['01-01'],
    endType: 'infinite', endCount: 10, endDate: toYmd(new Date().setFullYear(new Date().getFullYear() + 1)), startDate: toYmd(Date.now() + DAY)
  });

  const formatDay = (ymd, options) => new Date(`${ymd}T00:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...options });
  const joinInFrench = (items) => items.join(', ').replace(/, ([^,]*)$/, ' et $1');

  /** Une phrase, le rythme d'abord : « Toutes les 2 semaines, le lundi et le jeudi, 10 fois ». */
  function formatRecurrenceLabel(config) {
    if (!config?.enabled) return 'Non récurrente';
    const [every, unit, days] = {
      weekly: () => ['Toutes les', 'semaines', [...(config.weekdays || [])].sort((a, b) => (a || 7) - (b || 7)).map((day) => DAY_NAMES[day])],
      monthly: () => ['Tous les', 'mois', (config.monthDays || []).map((day) => (day === 1 ? '1er' : day))],
      yearly: () => ['Tous les', 'ans', (config.yearDates || []).map((date) => formatDay(`2000-${date}`))]
    }[config.frequency]();
    const parts = [config.interval > 1 ? `${every} ${config.interval} ${unit}` : `${every} ${unit}`];
    if (days.length) parts.push(joinInFrench(days.map((day) => `le ${day}`)));
    if (config.endType === 'count') parts.push(`${config.endCount} fois`);
    if (config.endType === 'until' && config.endDate) parts.push(`jusqu’au ${formatDay(config.endDate, { year: 'numeric' })}`);
    return parts.join(', ');
  }

  global.TaskMDARecurrence = { isValid, createDefaultConfig, generateOccurrenceDates, getNextOccurrence, formatRecurrenceLabel };
}(window));
