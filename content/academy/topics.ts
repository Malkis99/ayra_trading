import type { DirectionId, Topic, TopicLevel } from "./types";

type Extra = Omit<Partial<Topic>, "id" | "slug" | "direction" | "section" | "level" | "title">;

const topic = (id: string, slug: string, direction: DirectionId, section: string, level: TopicLevel, ru: string, en: string, extra: Extra = {}): Topic =>
  ({ id, slug, direction, section, level, title: { ru, en }, ...extra });

/**
 * The map of the official knowledge base (concept 2026-12-03, section 03). Titles only: no material is published in AC-1.
 * Topics with a summary are the seven that existed before AC-1 (Home's «Topic of the day» shows the summary).
 */
export const TOPICS: Topic[] = [
  // ── Trading basics ──
  topic("topic_market_participants", "market-participants", "basics", "market", 1, "Как устроены финансовые рынки и кто их участники", "How financial markets work and who takes part",
    { related: ["topic_order_types", "topic_liquidity_sessions"] }),
  topic("topic_exchange_otc", "exchange-and-otc", "basics", "market", 1, "Биржевой и внебиржевой рынок", "Exchange and over-the-counter markets",
    { keywords: ["OTC"], prerequisites: ["topic_market_participants"] }),
  topic("topic_order_types", "order-types", "basics", "market", 1, "Типы ордеров, исполнение, спред и проскальзывание", "Order types, execution, spread and slippage",
    { keywords: ["market", "limit", "stop", "spread", "slippage", "стоп-ордер", "лимитный", "рыночный"], prerequisites: ["topic_market_participants"] }),
  topic("topic_spread_costs", "spread-commission-slippage", "basics", "market", 2, "Издержки сделки: спред, комиссия, своп в расчётах", "Trading costs: spread, commission and swap in numbers",
    { prerequisites: ["topic_order_types"], related: ["topic_release_volatility"] }),
  topic("topic_liquidity_sessions", "liquidity-and-sessions", "basics", "market", 1, "Ликвидность и торговые сессии", "Liquidity and trading sessions",
    { keywords: ["London", "New York", "Tokyo"] }),

  topic("topic_stocks_indices", "stocks-and-indices", "basics", "instruments", 1, "Акции и индексы", "Stocks and indices",
    { keywords: ["S&P 500", "Nasdaq"] }),
  topic("topic_forex_pairs", "currency-pairs", "basics", "instruments", 1, "Валютные пары: котировка, пункт, лот", "Currency pairs: quote, pip, lot",
    { keywords: ["Forex", "FX", "pip", "EUR/USD"] }),
  topic("topic_crypto_market", "crypto-market", "basics", "instruments", 1, "Криптовалюты: круглосуточный рынок", "Crypto: a market that never closes",
    { keywords: ["BTC", "crypto"] }),
  topic("topic_futures_cfd", "futures-and-cfd", "basics", "instruments", 2, "Фьючерсы и CFD", "Futures and CFDs",
    { keywords: ["CFD"], prerequisites: ["topic_margin_leverage"], minorPractice: "restricted" }),

  topic("topic_pip_value", "pip-value", "basics", "account", 1, "Стоимость пункта и размер контракта", "Pip value and contract size",
    { keywords: ["pip"], prerequisites: ["topic_forex_pairs"], related: ["topic_position_size"] }),
  topic("topic_margin_leverage", "margin-and-leverage", "basics", "account", 2, "Маржа, плечо и маржин-колл", "Margin, leverage and margin call",
    { keywords: ["margin call"], related: ["topic_leverage_risk"], minorPractice: "restricted" }),
  topic("topic_swaps", "swaps-and-rollover", "basics", "account", 2, "Свопы и перенос позиции", "Swaps and rollover",
    { keywords: ["swap", "rollover"] }),

  topic("topic_trading_styles", "styles-and-timeframes", "basics", "process", 1, "Стили торговли и таймфреймы", "Trading styles and timeframes",
    { keywords: ["scalping", "swing"], related: ["topic_chart_types"] }),
  topic("topic_account_types", "demo-prop-live", "basics", "process", 2, "Демо, проп-оценка и реальный счёт", "Demo, prop evaluation and live account",
    { keywords: ["prop"], related: ["topic_prop_rules"], minorPractice: "restricted" }),

  // ── Technical analysis ──
  topic("topic_chart_types", "chart-types", "technical", "chart", 1, "Типы графиков и таймфреймы", "Chart types and timeframes"),
  topic("topic_candles", "candles", "technical", "chart", 1, "Свеча: что показывает и чего нет", "The candle: what it shows and what it does not",
    { keywords: ["OHLC"], prerequisites: ["topic_chart_types"] }),

  topic("topic_market_structure", "trend-and-range", "technical", "structure", 1, "Рыночная структура: тренд, диапазон, максимумы и минимумы", "Market structure: trend, range, highs and lows",
    { summary: { ru: "Тренды, боковики и смена направления на графике", en: "Trends, ranges and changes of direction on the chart" },
      prerequisites: ["topic_candles"] }),
  topic("topic_structure_break", "swings-and-structure-break", "technical", "structure", 2, "Экстремумы и слом структуры", "Swings and a break of structure",
    { prerequisites: ["topic_market_structure"] }),
  topic("topic_multi_timeframe", "multiple-timeframes", "technical", "structure", 2, "Анализ на нескольких таймфреймах", "Analysis across timeframes",
    { prerequisites: ["topic_market_structure"], related: ["topic_trading_styles"] }),

  topic("topic_support_resistance", "support-and-resistance", "technical", "levels", 1, "Поддержка и сопротивление как зоны", "Support and resistance as zones",
    { prerequisites: ["topic_candles"] }),
  topic("topic_breakouts", "breakouts-and-false-breakouts", "technical", "levels", 2, "Пробой и ложный пробой", "Breakouts and false breakouts",
    { prerequisites: ["topic_support_resistance"] }),

  topic("topic_atr", "atr-and-range", "technical", "volatility", 2, "ATR и средний диапазон", "ATR and average range",
    { keywords: ["ATR"], related: ["topic_stop_placement"] }),
  topic("topic_volume", "volume", "technical", "volatility", 2, "Объём: что доступно на Forex, а что нет", "Volume: what Forex has and what it lacks",
    { keywords: ["volume"] }),

  topic("topic_moving_averages", "moving-averages", "technical", "indicators", 1, "Скользящие средние", "Moving averages",
    { keywords: ["MA", "SMA", "EMA"] }),
  topic("topic_oscillators", "rsi-and-oscillators", "technical", "indicators", 2, "RSI и осцилляторы: что они измеряют", "RSI and oscillators: what they measure",
    { keywords: ["RSI", "MACD", "Stochastic"], prerequisites: ["topic_moving_averages"] }),
  topic("topic_indicator_limits", "indicator-limits-and-overfitting", "technical", "indicators", 3, "Ограничения индикаторов и подгонка", "Limits of indicators and overfitting",
    { keywords: ["overfitting"], prerequisites: ["topic_oscillators"], related: ["topic_rule_changes"] }),

  topic("topic_liquidity_behavior", "liquidity-and-price-behavior", "technical", "approaches", 2, "Ликвидность и поведение цены: что наблюдаемо, а что — интерпретация", "Liquidity and price behaviour: what is observable and what is interpretation",
    { keywords: ["liquidity", "SMC", "ICT", "stop hunt"], prerequisites: ["topic_market_structure", "topic_order_types"], related: ["topic_breakouts", "topic_price_action", "topic_liquidity_sessions"] }),
  topic("topic_price_action", "price-action", "technical", "approaches", 2, "Price Action и сетапы", "Price action and setups",
    { summary: { ru: "Анализ движения цены без лишних индикаторов", en: "Reading price movement without indicator noise" },
      keywords: ["price action", "setup"], prerequisites: ["topic_market_structure", "topic_support_resistance"] }),
  topic("topic_fibonacci_waves", "fibonacci-and-waves", "technical", "approaches", 3, "Фибоначчи и волны: интерпретации", "Fibonacci and waves: interpretations",
    { keywords: ["Fibonacci", "Elliott"], prerequisites: ["topic_market_structure"] }),
  topic("topic_method_testing", "testing-a-method", "technical", "approaches", 3, "Как проверять методику на истории", "How to test a method on history",
    { keywords: ["backtest"], prerequisites: ["topic_indicator_limits"], related: ["topic_backtest_rules"], tool: "backtest" }),

  // ── Fundamental analysis ──
  topic("topic_macro_indicators", "gdp-inflation-employment", "fundamental", "macro", 1, "Макроэкономические показатели и ожидания рынка", "Macroeconomic indicators and market expectations",
    { keywords: ["GDP", "CPI", "NFP", "consensus"], related: ["topic_reading_release", "topic_market_expectations"] }),
  topic("topic_reading_release", "reading-a-release", "fundamental", "macro", 1, "Как читать релиз: факт, прошлое, пересмотр", "Reading a release: actual, previous, revision",
    { keywords: ["actual", "previous"], prerequisites: ["topic_macro_indicators"], related: ["topic_event_calendar"] }),
  topic("topic_mom_yoy", "mom-yoy-seasonal", "fundamental", "macro", 2, "м/м и г/г, сезонная корректировка", "m/m and y/y, seasonal adjustment",
    { keywords: ["m/m", "y/y", "MoM", "YoY"], prerequisites: ["topic_reading_release"] }),
  topic("topic_leading_lagging", "leading-and-lagging", "fundamental", "macro", 2, "Опережающие и запаздывающие показатели", "Leading and lagging indicators",
    { prerequisites: ["topic_macro_indicators"] }),

  topic("topic_policy_rate", "policy-rate", "fundamental", "central-banks", 1, "Процентные ставки, инфляция и решения центральных банков", "Interest rates, inflation and central bank decisions",
    { keywords: ["Fed", "ECB", "FOMC", "rate"], prerequisites: ["topic_macro_indicators"] }),
  topic("topic_cb_meeting", "central-bank-meeting", "fundamental", "central-banks", 2, "Заседание: решение, заявление, пресс-конференция", "A meeting: decision, statement, press conference",
    { keywords: ["FOMC", "ECB"], prerequisites: ["topic_policy_rate"] }),
  topic("topic_market_expectations", "expectations-and-surprise", "fundamental", "central-banks", 3, "Ожидания рынка и «сюрприз»", "Market expectations and the surprise",
    { prerequisites: ["topic_cb_meeting"] }),

  topic("topic_yields_fx", "yields-and-currencies", "fundamental", "intermarket", 2, "Доходности облигаций и валюты", "Bond yields and currencies",
    { keywords: ["yield", "bonds"], prerequisites: ["topic_policy_rate"] }),
  topic("topic_risk_on_off", "risk-on-risk-off", "fundamental", "intermarket", 2, "Risk-on и risk-off", "Risk-on and risk-off",
    { keywords: ["risk-on", "risk-off"] }),
  topic("topic_commodity_fx", "commodities-and-currencies", "fundamental", "intermarket", 2, "Сырьё и валюты стран-экспортёров", "Commodities and exporters' currencies",
    { keywords: ["oil", "gold", "AUD", "CAD"] }),

  topic("topic_event_calendar", "event-calendar", "fundamental", "events", 1, "Календарь событий: важность и время", "The event calendar: importance and time"),
  topic("topic_release_volatility", "spreads-at-release", "fundamental", "events", 2, "Спред и проскальзывание в момент релиза", "Spread and slippage at the release",
    { prerequisites: ["topic_spread_costs", "topic_event_calendar"] }),
  topic("topic_earnings", "company-earnings", "fundamental", "events", 3, "Отчётность компаний для акций", "Company earnings for stocks",
    { keywords: ["earnings"], prerequisites: ["topic_stocks_indices"] }),

  // ── Trader psychology ──
  topic("topic_probabilistic_thinking", "probabilistic-thinking", "psychology", "uncertainty", 1, "Вероятностное мышление", "Probabilistic thinking"),
  topic("topic_streaks_randomness", "streaks-and-randomness", "psychology", "uncertainty", 2, "Серии результатов и случайность", "Streaks and randomness",
    { prerequisites: ["topic_probabilistic_thinking"] }),
  topic("topic_outcome_vs_decision", "outcome-and-decision-quality", "psychology", "uncertainty", 2, "Результат и качество решения", "Outcome and decision quality",
    { prerequisites: ["topic_probabilistic_thinking"], related: ["topic_trade_review"] }),

  topic("topic_biases", "confirmation-anchoring-survivorship", "psychology", "biases", 1, "Эмоции, когнитивные искажения и принятие решений", "Emotions, cognitive biases and decision-making",
    { prerequisites: ["topic_probabilistic_thinking"] }),
  topic("topic_loss_aversion", "loss-aversion", "psychology", "biases", 2, "Неприятие потерь и эффект диспозиции", "Loss aversion and the disposition effect",
    { prerequisites: ["topic_biases"] }),
  topic("topic_overconfidence", "overconfidence", "psychology", "biases", 2, "Самоуверенность после серии прибылей", "Overconfidence after a winning streak",
    { prerequisites: ["topic_biases"], related: ["topic_streaks_randomness"] }),

  topic("topic_psychology", "fomo-and-impulse", "psychology", "emotions", 1, "Страх убытка, FOMO и импульсивные сделки", "Fear of loss, FOMO and impulsive trades",
    { summary: { ru: "Как замечать страх упустить движение или потерять и не входить вне плана", en: "How to notice the fear of missing out or of losing, and stay with the plan" },
      keywords: ["FOMO"], prerequisites: ["topic_biases"], related: ["topic_entry_exit_rules", "topic_loss_aversion"] }),
  topic("topic_tilt", "tilt-after-losses", "psychology", "emotions", 2, "Тильт после убытков", "Tilt after losses",
    { keywords: ["tilt"], related: ["topic_pause_after_limit"] }),
  topic("topic_fatigue", "fatigue-and-decisions", "psychology", "emotions", 2, "Усталость, сон и качество решений", "Fatigue, sleep and decision quality"),

  topic("topic_trade_review", "reviewing-a-trade", "psychology", "reflection", 1, "Разбор сделки без самообвинения", "Reviewing a trade without self-blame",
    { prerequisites: ["topic_journal"] }),
  topic("topic_recurring_mistakes", "recurring-mistakes", "psychology", "reflection", 2, "Как замечать свои повторяющиеся ошибки", "Spotting your recurring mistakes",
    { prerequisites: ["topic_trade_review"] }),

  // ── Risk management ──
  topic("topic_risk_mgmt", "risk-in-money-and-percent", "risk", "per-trade", 1, "Риск на сделку, размер позиции и соотношение риска к прибыли", "Risk per trade, position size and risk/reward",
    { summary: { ru: "Сколько можно потерять в одной сделке, каким должен быть объём и что даёт соотношение риска к прибыли", en: "How much one trade may lose, what size follows from it and what risk/reward really tells you" },
      keywords: ["R:R", "lot", "position size"], prerequisites: ["topic_pip_value"], related: ["topic_risk_reward", "topic_spread_costs"] }),
  topic("topic_position_size", "position-size", "risk", "per-trade", 1, "Размер позиции от стопа", "Position size from the stop",
    { keywords: ["lot", "position size"], prerequisites: ["topic_risk_mgmt", "topic_pip_value"] }),
  topic("topic_stop_placement", "stop-placement", "risk", "per-trade", 2, "Где ставить стоп: структура и волатильность", "Where to place the stop: structure and volatility",
    { keywords: ["stop loss"], prerequisites: ["topic_position_size", "topic_atr"] }),

  topic("topic_risk_reward", "risk-reward", "risk", "ratios", 1, "Риск/прибыль и нужная доля прибыльных", "Risk/reward and the win rate it needs",
    { keywords: ["R:R", "win rate"] }),
  topic("topic_expectancy", "expectancy", "risk", "ratios", 2, "Математическое ожидание системы", "Expectancy of a system",
    { keywords: ["expectancy"], prerequisites: ["topic_risk_reward"] }),

  topic("topic_drawdown", "drawdown-and-recovery", "risk", "account", 1, "Серия убытков, просадка и риск разорения", "Losing streaks, drawdown and risk of ruin",
    { keywords: ["drawdown", "risk of ruin"], prerequisites: ["topic_risk_mgmt"], related: ["topic_risk_of_ruin", "topic_streaks_randomness"] }),
  topic("topic_loss_limits", "daily-and-weekly-limits", "risk", "account", 2, "Дневные и недельные лимиты", "Daily and weekly limits",
    { prerequisites: ["topic_drawdown"], related: ["topic_discipline"] }),
  topic("topic_correlation", "correlated-positions", "risk", "account", 3, "Корреляция открытых позиций", "Correlated open positions",
    { keywords: ["correlation"], prerequisites: ["topic_position_size"] }),
  topic("topic_risk_of_ruin", "risk-of-ruin", "risk", "account", 3, "Риск разорения и размер риска", "Risk of ruin and risk size",
    { prerequisites: ["topic_expectancy", "topic_drawdown"] }),

  topic("topic_gaps", "gaps-and-weekends", "risk", "special", 2, "Гэпы, выходные и проскальзывание", "Gaps, weekends and slippage",
    { keywords: ["gap"], prerequisites: ["topic_spread_costs"] }),
  topic("topic_prop_rules", "prop-firm-limits", "risk", "special", 2, "Правила проп-компаний: лимиты просадки", "Prop firm rules: drawdown limits",
    { keywords: ["prop", "trailing drawdown"], prerequisites: ["topic_drawdown"], minorPractice: "restricted" }),
  topic("topic_leverage_risk", "leverage-as-risk", "risk", "special", 2, "Плечо как множитель риска", "Leverage as a risk multiplier",
    { keywords: ["leverage"], prerequisites: ["topic_margin_leverage", "topic_risk_mgmt"], minorPractice: "restricted" }),

  // ── Trading discipline ──
  topic("topic_discipline", "trading-plan", "discipline", "plan", 1, "Торговый план и правила исполнения", "The trading plan and execution rules",
    { summary: { ru: "Какие правила записать заранее и как выполнять их без импровизации", en: "Which rules to write down in advance and how to follow them without improvising" },
      related: ["topic_risk_mgmt", "topic_loss_limits"] }),
  topic("topic_entry_exit_rules", "entry-and-exit-checklist", "discipline", "plan", 1, "Правила входа и выхода как чек-лист", "Entry and exit rules as a checklist",
    { prerequisites: ["topic_discipline"] }),
  topic("topic_bad_day_rules", "bad-day-rules", "discipline", "plan", 2, "Правила на «плохой день»", "Rules for a bad day",
    { prerequisites: ["topic_discipline"], related: ["topic_tilt"] }),

  topic("topic_journal", "trade-journal", "discipline", "routine", 1, "Ведение журнала и объективный разбор торговых решений", "Keeping a journal and reviewing trading decisions objectively",
    { summary: { ru: "Что записывать о сделке и как разбирать решения, а не только результат", en: "What to record about a trade and how to review decisions, not just outcomes" },
      prerequisites: ["topic_discipline"], related: ["topic_trade_review", "topic_post_session"] }),
  topic("topic_pre_session", "pre-session", "discipline", "routine", 1, "Подготовка к сессии", "Preparing for the session",
    { related: ["topic_event_calendar"] }),
  topic("topic_post_session", "post-session", "discipline", "routine", 1, "Пост-сессия и запись в журнал", "Post-session and the journal entry",
    { prerequisites: ["topic_journal"] }),
  topic("topic_weekly_review", "weekly-review", "discipline", "routine", 2, "Недельный обзор", "The weekly review",
    { prerequisites: ["topic_post_session"] }),

  topic("topic_plan_deviations", "plan-deviations", "discipline", "execution", 2, "Отклонения от плана: учёт и разбор", "Deviations from the plan: logging and review",
    { prerequisites: ["topic_discipline"], related: ["topic_recurring_mistakes"] }),
  topic("topic_pause_after_limit", "pause-after-a-limit", "discipline", "execution", 2, "Пауза после нарушения лимита", "A pause after a broken limit",
    { prerequisites: ["topic_loss_limits"] }),

  topic("topic_basics", "systematic-approach", "discipline", "system", 1, "Основы системного подхода", "Basics of a systematic approach",
    { summary: { ru: "Правила вместо импровизации: что делает торговлю системной", en: "Rules instead of improvisation: what makes trading systematic" },
      prerequisites: ["topic_discipline"] }),
  topic("topic_rule_changes", "changing-rules-without-overfitting", "discipline", "system", 3, "Как менять правила без подгонки", "Changing rules without overfitting",
    { prerequisites: ["topic_expectancy", "topic_basics"] }),
  topic("topic_backtest_rules", "backtest-as-a-rule-check", "discipline", "system", 3, "Бэктест как проверка правил", "A backtest as a check of the rules",
    { keywords: ["backtest"], prerequisites: ["topic_basics"], tool: "backtest" }),
];
