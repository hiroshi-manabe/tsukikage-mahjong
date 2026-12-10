// The UI receives only the indicators that the engine has publicly revealed.

export function bonusTile(indicator) {
  const [suit, rank] = indicator;
  let cycle = '123456789';
  if (suit === 'z') cycle = Number(rank) <= 4 ? '1234' : '567';
  const index = cycle.indexOf(rank === '0' ? '5' : rank);
  return suit + cycle[(index + 1) % cycle.length];
}

export function bonusCount(code, bonuses) {
  const red = code[1] === '0';
  const face = red ? code[0] + '5' : code;
  return bonuses.filter(bonus => bonus === face).length + Number(red);
}
