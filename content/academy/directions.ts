import type { Direction } from "./types";

/** The six directions of the Academy, in the order the owner listed them; sections in study order. */
export const DIRECTIONS: Direction[] = [
  {
    id: "basics",
    slug: "basics",
    title: { ru: "Основы трейдинга", en: "Trading basics" },
    tagline: { ru: "Рынок, ордера, инструменты, счёт", en: "Markets, orders, instruments, account" },
    sections: [
      { id: "market", title: { ru: "Как устроен рынок", en: "How the market works" } },
      { id: "instruments", title: { ru: "Инструменты", en: "Instruments" } },
      { id: "account", title: { ru: "Счёт и расчёты", en: "Account and calculations" } },
      { id: "process", title: { ru: "Торговый процесс", en: "Trading process" } },
    ],
  },
  {
    id: "technical",
    slug: "technical",
    title: { ru: "Технический анализ", en: "Technical analysis" },
    tagline: { ru: "График, структура, уровни, волатильность", en: "Charts, structure, levels, volatility" },
    sections: [
      { id: "chart", title: { ru: "График", en: "The chart" } },
      { id: "structure", title: { ru: "Структура рынка", en: "Market structure" } },
      { id: "levels", title: { ru: "Уровни", en: "Levels" } },
      { id: "volatility", title: { ru: "Волатильность и объём", en: "Volatility and volume" } },
      { id: "indicators", title: { ru: "Индикаторы", en: "Indicators" } },
      { id: "approaches", title: { ru: "Подходы", en: "Approaches" } },
    ],
  },
  {
    id: "fundamental",
    slug: "fundamental",
    title: { ru: "Фундаментальный анализ", en: "Fundamental analysis" },
    tagline: { ru: "Данные, центробанки, релизы", en: "Data, central banks, releases" },
    sections: [
      { id: "macro", title: { ru: "Макроэкономика", en: "Macroeconomics" } },
      { id: "central-banks", title: { ru: "Центральные банки", en: "Central banks" } },
      { id: "intermarket", title: { ru: "Связи рынков", en: "Intermarket links" } },
      { id: "events", title: { ru: "Торговля вокруг событий", en: "Trading around events" } },
    ],
  },
  {
    id: "psychology",
    slug: "psychology",
    title: { ru: "Психология трейдера", en: "Trader psychology" },
    tagline: { ru: "Решения, искажения, состояние", en: "Decisions, biases, state of mind" },
    sections: [
      { id: "uncertainty", title: { ru: "Решения в неопределённости", en: "Decisions under uncertainty" } },
      { id: "biases", title: { ru: "Когнитивные искажения", en: "Cognitive biases" } },
      { id: "emotions", title: { ru: "Эмоции и состояние", en: "Emotions and state" } },
      { id: "reflection", title: { ru: "Рефлексия", en: "Reflection" } },
    ],
  },
  {
    id: "risk",
    slug: "risk",
    title: { ru: "Управление рисками", en: "Risk management" },
    tagline: { ru: "Позиция, стоп, просадка, лимиты", en: "Position, stop, drawdown, limits" },
    sections: [
      { id: "per-trade", title: { ru: "Риск на сделку", en: "Risk per trade" } },
      { id: "ratios", title: { ru: "Соотношения", en: "Ratios" } },
      { id: "account", title: { ru: "Счёт", en: "The account" } },
      { id: "special", title: { ru: "Особые риски", en: "Special risks" } },
    ],
  },
  {
    id: "discipline",
    slug: "discipline",
    title: { ru: "Торговая дисциплина", en: "Trading discipline" },
    tagline: { ru: "План, рутина, исполнение", en: "Plan, routine, execution" },
    sections: [
      { id: "plan", title: { ru: "Торговый план", en: "Trading plan" } },
      { id: "routine", title: { ru: "Рутина", en: "Routine" } },
      { id: "execution", title: { ru: "Исполнение", en: "Execution" } },
      { id: "system", title: { ru: "Развитие системы", en: "Developing the system" } },
    ],
  },
];
