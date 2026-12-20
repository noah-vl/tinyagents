// Splits raw terminal input into keys: arrows, SGR mouse events, escape, characters.
export const parseKeys = (s) => s.match(/\x1b\[<[\d;]+[Mm]|\x1b\[[A-D]|\x1b|[^]/g) || [];
