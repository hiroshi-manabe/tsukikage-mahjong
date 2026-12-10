export const DEFAULT_RULES = Object.freeze({
  length: 'east',
  redFives: true,
  openTanyao: true,
  doubleRon: true,
  ippatsu: true,
  uraDora: true,
  kiriage: false,
  bustEnd: true,
  agariYame: true,
})

export function coreRuleOptions(settings = {}) {
  const rules = { ...DEFAULT_RULES, ...settings }
  const red = rules.redFives ? 1 : 0
  return {
    '場数': { single: 0, east: 1, south: 2 }[rules.length] ?? 1,
    '赤牌': { m: red, p: red, s: red },
    'クイタンあり': rules.openTanyao,
    '最大同時和了数': rules.doubleRon ? 2 : 1,
    '一発あり': rules.ippatsu,
    '裏ドラあり': rules.uraDora,
    '切り上げ満貫あり': rules.kiriage,
    'トビ終了あり': rules.bustEnd,
    'オーラス止めあり': rules.agariYame,
    '喰い替え許可レベル': 0,
  }
}
