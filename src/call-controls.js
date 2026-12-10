// Only an opponent's call window includes a pass. Own-turn kan, riichi and
// nine-terminals decisions stay available under every call setting.
export function callChoices(state, prefs) {
  const { actions } = state;
  const win = prefs.autoWin && actions.find(a => a.type === 'ron' || a.type === 'tsumo');
  if (win) return { manual: [], automatic: win };

  const pass = actions.find(a => a.type === 'pass');
  if (!pass || (!prefs.noCalls && !prefs.valueCallsOnly)) return { manual: actions };

  const manual = actions.filter(a => {
    if (!['chi', 'pon', 'kan'].includes(a.type)) return true;
    if (prefs.noCalls || a.type === 'chi') return false;
    const tile = a.tiles[0];
    if (tile[0] !== 'z') return false;
    const rank = Number(tile[1]);
    const wind = '東南西北'[rank - 1];
    return rank >= 5 || wind === state.roundWind || wind === state.players[0].wind;
  });
  return manual.length === 1 ? { manual: [], automatic: pass } : { manual };
}
