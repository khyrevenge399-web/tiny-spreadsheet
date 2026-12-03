// tiny-sheet: a from-scratch evaluator for make.fun's tiny spreadsheet subset (SPEC.md v1).
// One program, Node 22, no dependencies, no network. Reads every workbook of a set from
// $MAKEFUN_INPUT_DIR/<id>/workbook.txt and writes $MAKEFUN_OUTPUT_DIR/<id>/values.txt.
//
// Values: a number (JS double), a string, a boolean, blank (null) or an error ({ code }).
// Errors are the seven codes of the SPEC: #DIV/0! #VALUE! #REF! #NAME? #N/A #NUM! #CIRC!
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------- errors

function err(code) {
  return { code };
}
function isErr(v) {
  return v !== null && typeof v === 'object' && typeof v.code === 'string';
}

// ---------------------------------------------------------------- scanner
//
// Tokens: numbers (digits, optional fraction), strings ("..." with "" as one quote),
// cell references and ranges (A1, $B$7, C3:A1 — either corner order), words (function
// names, TRUE, FALSE, or a bare word), and operators. A reference is only a reference
// when the character after it is not a letter, digit, underscore, dot or open paren,
// so A1B stays one word and A1( stays a call name.

function scanRef(src, i) {
  const n = src.length;
  let j = i;
  const oneCell = () => {
    if (src[j] === '$') j++;
    if (j >= n || src[j] < 'A' || src[j] > 'Z') return null;
    const col = src.charCodeAt(j) - 64;
    j++;
    if (src[j] === '$') j++;
    if (j >= n || src[j] < '1' || src[j] > '9') return null;
    let row = src[j];
    j++;
    let digits = 1;
    while (digits < 3 && j < n && src[j] >= '0' && src[j] <= '9') {
      row += src[j];
      j++;
      digits++;
    }
    return { c: col, r: Number(row) };
  };
  const first = oneCell();
  if (first === null) return null;
  let second = null;
  if (src[j] === ':') {
    j++;
    second = oneCell();
    if (second === null) return null;
  }
  if (j < n) {
    const ch = src[j];
    const tail =
      (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || (ch >= '0' && ch <= '9') || ch === '_' || ch === '.' || ch === '(';
    if (tail) return null;
  }
  if (second === null) return { tok: { k: 'cell', c: first.c, r: first.r }, end: j };
  return {
    tok: {
      k: 'rect',
      c1: Math.min(first.c, second.c),
      r1: Math.min(first.r, second.r),
      c2: Math.max(first.c, second.c),
      r2: Math.max(first.r, second.r),
    },
    end: j,
  };
}

function tokenize(src) {
  const toks = [];
  const n = src.length;
  let i = 0;
  const isDigit = (ch) => ch >= '0' && ch <= '9';
  const isLetter = (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z');
  const isWordChar = (ch) => isLetter(ch) || isDigit(ch) || ch === '_' || ch === '.';
  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') {
      i++;
      continue;
    }
    if (isDigit(ch)) {
      let j = i;
      while (j < n && isDigit(src[j])) j++;
      if (src[j] === '.' && j + 1 < n && isDigit(src[j + 1])) {
        j++;
        while (j < n && isDigit(src[j])) j++;
      }
      toks.push({ k: 'num', v: Number(src.slice(i, j)) });
      i = j;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let s = '';
      for (;;) {
        if (j >= n) throw new SyntaxError('unterminated string in ' + JSON.stringify(src));
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            s += '"';
            j += 2;
            continue;
          }
          j++;
          break;
        }
        s += src[j];
        j++;
      }
      toks.push({ k: 'str', v: s });
      i = j;
      continue;
    }
    if (ch === '$' || isLetter(ch) || ch === '_') {
      const ref = scanRef(src, i);
      if (ref !== null) {
        toks.push(ref.tok);
        i = ref.end;
        continue;
      }
      if (isLetter(ch) || ch === '_') {
        let j = i;
        while (j < n && isWordChar(src[j])) j++;
        toks.push({ k: 'word', v: src.slice(i, j).toUpperCase() });
        i = j;
        continue;
      }
      throw new SyntaxError('no token at ' + i + ' of ' + JSON.stringify(src));
    }
    if (src.startsWith('<>', i) || src.startsWith('<=', i) || src.startsWith('>=', i)) {
      toks.push({ k: 'op', v: src.slice(i, i + 2) });
      i += 2;
      continue;
    }
    if ('+-*/^&=<>%(),'.includes(ch)) {
      toks.push({ k: 'op', v: ch });
      i++;
      continue;
    }
    throw new SyntaxError('no token at ' + i + ' of ' + JSON.stringify(src));
  }
  return toks;
}

// ---------------------------------------------------------------- parser
//
// Precedence, loosest first: comparison, concatenation (&), additive, multiplicative,
// power (^, left to right), percent (postfix), sign (prefix, tighter than ^), primary.

function parseFormula(src) {
  const ts = tokenize(src);
  let i = 0;
  const isOp = (v) => i < ts.length && ts[i].k === 'op' && ts[i].v === v;
  const eat = (v) => {
    if (!isOp(v)) throw new SyntaxError('expected ' + v + ' in ' + JSON.stringify(src));
    i++;
  };
  const binary = (next, ops) => () => {
    let a = next();
    while (i < ts.length && ts[i].k === 'op' && ops.includes(ts[i].v)) {
      const op = ts[i++].v;
      a = { k: 'bin', op, a, b: next() };
    }
    return a;
  };
  const primary = () => {
    const t = ts[i++];
    if (t === undefined) throw new SyntaxError('unexpected end of ' + JSON.stringify(src));
    if (t.k === 'num') return { k: 'num', v: t.v };
    if (t.k === 'str') return { k: 'str', v: t.v };
    if (t.k === 'cell') return { k: 'cell', c: t.c, r: t.r };
    if (t.k === 'rect') return { k: 'rect', c1: t.c1, r1: t.r1, c2: t.c2, r2: t.r2 };
    if (t.k === 'word') {
      if (isOp('(')) {
        i++;
        const args = [];
        if (!isOp(')')) {
          args.push(cmp());
          while (isOp(',')) {
            i++;
            args.push(cmp());
          }
        }
        eat(')');
        return { k: 'call', name: t.v, args };
      }
      if (t.v === 'TRUE') return { k: 'bool', v: true };
      if (t.v === 'FALSE') return { k: 'bool', v: false };
      return { k: 'name', v: t.v };
    }
    if (t.k === 'op' && t.v === '(') {
      const e = cmp();
      eat(')');
      return e;
    }
    throw new SyntaxError('unexpected token in ' + JSON.stringify(src));
  };
  const unary = () => {
    if (isOp('-') || isOp('+')) {
      const op = ts[i++].v;
      return { k: 'neg', op, a: unary() };
    }
    return primary();
  };
  const pct = () => {
    let a = unary();
    while (isOp('%')) {
      i++;
      a = { k: 'pct', a };
    }
    return a;
  };
  const pow = binary(pct, ['^']);
  const mul = binary(pow, ['*', '/']);
  const add = binary(mul, ['+', '-']);
  const cat = binary(add, ['&']);
  const cmp = binary(cat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = cmp();
  if (i < ts.length) throw new SyntaxError('trailing tokens in ' + JSON.stringify(src));
  return tree;
}

// ---------------------------------------------------------------- workbook
//
// A cell's content as typed: a formula (=...), text ('... with the apostrophe dropped),
// a boolean, a number, or anything else as text.

function constantOf(content) {
  if (content.startsWith("'")) return content.slice(1);
  if (content === 'TRUE') return true;
  if (content === 'FALSE') return false;
  if (/^-?\d+(\.\d+)?$/.test(content)) return Number(content);
  return content;
}

function parseWorkbook(text) {
  const cells = [];
  for (const line of text.split('\n')) {
    if (line === '') continue;
    const tab = line.indexOf('\t');
    const m = /^([A-Z])([1-9]\d{0,2})$/.exec(line.slice(0, tab));
    if (tab < 0 || m === null) throw new Error('workbook.txt: a line that is no <ref>\t<content>');
    const c = m[1].charCodeAt(0) - 64;
    const r = Number(m[2]);
    const content = line.slice(tab + 1);
    const formula = content.startsWith('=');
    cells.push({
      ref: m[0],
      c,
      r,
      content,
      formula,
      ast: formula ? parseFormula(content.slice(1)) : null,
      value: formula ? undefined : constantOf(content),
      settled: !formula,
    });
  }
  return cells;
}

// Every cell a tree names: single references, and every cell of every range.
function collectNames(tree, singles, rects) {
  if (tree.k === 'cell') singles.push(tree);
  else if (tree.k === 'rect') rects.push(tree);
  else if (tree.k === 'bin') {
    collectNames(tree.a, singles, rects);
    collectNames(tree.b, singles, rects);
  } else if (tree.k === 'neg' || tree.k === 'pct') collectNames(tree.a, singles, rects);
  else if (tree.k === 'call') for (const a of tree.args) collectNames(a, singles, rects);
}

// The reference graph: an edge from each formula cell to every formula cell its
// formula names, through any reference or any range, in any argument, whether that
// argument would be evaluated or not. Tarjan's strongly connected components: every
// formula cell on a cycle (a component of two or more, or one naming itself) is #CIRC!.
function findCircular(cells) {
  const byKey = new Map();
  for (const cell of cells) byKey.set(cell.r * 32 + cell.c, cell);
  const formulas = cells.filter((x) => x.formula);
  const deps = new Map();
  for (const f of formulas) {
    const singles = [];
    const rects = [];
    collectNames(f.ast, singles, rects);
    const out = new Set();
    for (const s of singles) {
      const g = byKey.get(s.r * 32 + s.c);
      if (g !== undefined && g.formula) out.add(g);
    }
    for (const q of rects) {
      for (const g of formulas) {
        if (g.c >= q.c1 && g.c <= q.c2 && g.r >= q.r1 && g.r <= q.r2) out.add(g);
      }
    }
    deps.set(f, [...out]);
  }
  const circular = new Set();
  let counter = 0;
  const index = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const visit = (v) => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    onStack.add(v);
    for (const w of deps.get(v)) {
      if (!index.has(w)) {
        visit(w);
        low.set(v, Math.min(low.get(v), low.get(w)));
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), index.get(w)));
      }
    }
    if (low.get(v) === index.get(v)) {
      const component = [];
      let w;
      do {
        w = stack.pop();
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      if (component.length > 1 || deps.get(v).includes(v)) {
        for (const x of component) circular.add(x);
      }
    }
  };
  for (const f of formulas) if (!index.has(f)) visit(f);
  return circular;
}

// ---------------------------------------------------------------- coercions

const TEXT_NUMBER_RE = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s*(%?)\s*$/;

// to number: a number is itself, TRUE is 1 and FALSE 0, blank is 0; text is its number
// when, spaces trimmed, it is a signed number with an optional fraction and exponent
// and an optional % (which divides by 100); any other text is #VALUE!; an error stays.
function toNum(v) {
  if (typeof v === 'number') return v;
  if (v === null) return 0;
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const m = TEXT_NUMBER_RE.exec(v);
  if (m === null) return err('#VALUE!');
  return m[2] === '%' ? Number(m[1]) / 100 : Number(m[1]);
}

// A number as fifteen-digit text: fifteen significant digits, trailing zeros dropped.
function numToText(n) {
  if (n === 0) return '0';
  return String(Number(n.toPrecision(15)));
}

// to text: text is itself, blank is the empty text, TRUE is TRUE and FALSE is FALSE,
// a number is its fifteen-digit text.
function toText(v) {
  if (typeof v === 'string') return v;
  if (v === null) return '';
  if (isErr(v)) return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return numToText(v);
}

// to boolean: a boolean is itself, a number is TRUE when it is not 0, blank is FALSE,
// the text TRUE or FALSE in any case is that boolean, other text is #VALUE!.
function toBool(v) {
  if (typeof v === 'boolean') return v;
  if (isErr(v)) return v;
  if (v === null) return false;
  if (typeof v === 'number') return v !== 0;
  const u = v.toUpperCase();
  if (u === 'TRUE') return true;
  if (u === 'FALSE') return false;
  return err('#VALUE!');
}

const typeRank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);

// -1, 0 or 1: a before b in the comparison order (numbers, then text case-folded,
// then FALSE and TRUE). A blank operand takes the other side's type.
function compare(a, b) {
  if (a === null || b === null) {
    if (a === null && b === null) return 0;
    if (a === null) a = typeof b === 'number' ? 0 : typeof b === 'string' ? '' : false;
    else b = typeof a === 'number' ? 0 : typeof a === 'string' ? '' : false;
  }
  const ra = typeRank(a);
  const rb = typeRank(b);
  if (ra !== rb) return ra < rb ? -1 : 1;
  if (ra === 1) {
    const la = a.toLowerCase();
    const lb = b.toLowerCase();
    return la < lb ? -1 : la > lb ? 1 : 0;
  }
  const x = Number(a);
  const y = Number(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const sameType = (a, b) => a !== null && b !== null && !isErr(a) && !isErr(b) && typeRank(a) === typeRank(b);

// Integer arguments are coerced to number, then truncated toward zero.
function whole(v) {
  return isErr(v) ? v : Math.trunc(v);
}
function intArg(node, ev) {
  return whole(toNum(ev(node)));
}

// A result that is not finite is #NUM!.
function fin(x) {
  return Number.isFinite(x) ? x : err('#NUM!');
}

// ---------------------------------------------------------------- evaluation

function makeEvaluator(cells, circular) {
  const byKey = new Map();
  for (const cell of cells) byKey.set(cell.r * 32 + cell.c, cell);

  const cellValue = (c, r) => {
    const x = byKey.get(r * 32 + c);
    if (x === undefined) return null;
    if (!x.formula) return x.value;
    if (circular.has(x)) return err('#CIRC!');
    if (!x.settled) {
      const v = ev(x.ast);
      x.value = v === null ? 0 : v === undefined ? err('#VALUE!') : v;
      x.settled = true;
    }
    return x.value;
  };

  // A reference or a range as a rectangle of cells, or null for anything else.
  const asRect = (node) => {
    if (node.k === 'rect') return node;
    if (node.k === 'cell') return { c1: node.c, r1: node.r, c2: node.c, r2: node.r };
    return null;
  };
  const rectCells = (q) => {
    const out = [];
    for (let r = q.r1; r <= q.r2; r++) {
      for (let c = q.c1; c <= q.c2; c++) out.push(cellValue(c, r));
    }
    return out;
  };

  // The numbers SUM, AVERAGE, MIN and MAX read: a reference's numbers (its first
  // error stops them), a value coerced to number (its error stops them).
  const numbers = (args) => {
    const out = [];
    for (const a of args) {
      const q = asRect(a);
      if (q !== null) {
        for (const v of rectCells(q)) {
          if (isErr(v)) return v;
          if (typeof v === 'number') out.push(v);
        }
      } else {
        const v = toNum(ev(a));
        if (isErr(v)) return v;
        out.push(v);
      }
    }
    return out;
  };

  // The position (0-based) MATCH and VLOOKUP find for v in list by match type t
  // (0, 1 or -1), -1 when none. Cells that are blank, errors or of another type than
  // the value are skipped. Type 0: the first equal one. Type 1: the last one at or
  // below the value, stopping at the first one above it. Type -1: the last one at or
  // above the value, stopping at the first one below it.
  const lookup = (v, list, t) => {
    let found = -1;
    for (let k = 0; k < list.length; k++) {
      const x = list[k];
      if (!sameType(x, v)) continue;
      const o = compare(x, v);
      if (t === 0) {
        if (o === 0) return k;
      } else if (t === 1 ? o <= 0 : o >= 0) found = k;
      else break;
    }
    return found;
  };

  const argCount = (args, lo, hi) => args.length >= lo && args.length <= hi;

  const FUNCTIONS = {
    SUM: (args) => {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let s = 0;
      for (const x of xs) s += x;
      return fin(s);
    },
    AVERAGE: (args) => {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      if (xs.length === 0) return err('#DIV/0!');
      let s = 0;
      for (const x of xs) s += x;
      return fin(s / xs.length);
    },
    MIN: (args) => {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x < m) m = x;
      return m;
    },
    MAX: (args) => {
      const xs = numbers(args);
      if (isErr(xs)) return xs;
      let m = xs.length === 0 ? 0 : xs[0];
      for (const x of xs) if (x > m) m = x;
      return m;
    },
    COUNT: (args) => {
      let n = 0;
      for (const a of args) {
        const q = asRect(a);
        if (q !== null) {
          for (const v of rectCells(q)) if (typeof v === 'number') n++;
          continue;
        }
        const v = ev(a);
        if (typeof v === 'number') n++;
        else if (typeof v === 'boolean' || (typeof v === 'string' && !isErr(toNum(v)))) n++;
      }
      return n;
    },
    IF: (args) => {
      if (!argCount(args, 2, 3)) return err('#VALUE!');
      const c = toBool(ev(args[0]));
      if (isErr(c)) return c;
      if (c) return ev(args[1]);
      return args.length === 3 ? ev(args[2]) : false;
    },
    VLOOKUP: (args) => {
      if (!argCount(args, 3, 4)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = asRect(args[1]);
      if (q === null) return err('#VALUE!');
      const col = intArg(args[2], ev);
      if (isErr(col)) return col;
      const approx = args.length === 4 ? toBool(ev(args[3])) : true;
      if (isErr(approx)) return approx;
      if (col < 1) return err('#VALUE!');
      if (col > q.c2 - q.c1 + 1) return err('#REF!');
      const keys = rectCells({ c1: q.c1, r1: q.r1, c2: q.c1, r2: q.r2 });
      const k = lookup(v, keys, approx ? 1 : 0);
      if (k < 0) return err('#N/A');
      return cellValue(q.c1 + col - 1, q.r1 + k);
    },
    INDEX: (args) => {
      if (!argCount(args, 2, 3)) return err('#VALUE!');
      const q = asRect(args[0]);
      if (q === null) return err('#VALUE!');
      let row = intArg(args[1], ev);
      if (isErr(row)) return row;
      let col = 1;
      if (args.length === 3) {
        col = intArg(args[2], ev);
        if (isErr(col)) return col;
      } else if (q.r1 === q.r2 && q.c2 > q.c1) {
        col = row;
        row = 1;
      }
      if (row < 1 || col < 1) return err('#VALUE!');
      if (row > q.r2 - q.r1 + 1 || col > q.c2 - q.c1 + 1) return err('#REF!');
      return cellValue(q.c1 + col - 1, q.r1 + row - 1);
    },
    MATCH: (args) => {
      if (!argCount(args, 2, 3)) return err('#VALUE!');
      const v = ev(args[0]);
      if (isErr(v)) return v;
      if (v === null) return err('#N/A');
      const q = asRect(args[1]);
      if (q === null) return err('#VALUE!');
      let t = 1;
      if (args.length === 3) {
        t = intArg(args[2], ev);
        if (isErr(t)) return t;
        t = Math.sign(t);
      }
      if (q.r1 !== q.r2 && q.c1 !== q.c2) return err('#N/A');
      const k = lookup(v, rectCells(q), t);
      return k < 0 ? err('#N/A') : k + 1;
    },
    CONCAT: (args) => {
      let s = '';
      for (const a of args) {
        const q = asRect(a);
        const vs = q !== null ? rectCells(q) : [ev(a)];
        for (const v of vs) {
          const t = toText(v);
          if (isErr(t)) return t;
          s += t;
        }
      }
      return s;
    },
    LEFT: (args) => side(args, true),
    RIGHT: (args) => side(args, false),
    LEN: (args) => {
      if (!argCount(args, 1, 1)) return err('#VALUE!');
      const t = toText(ev(args[0]));
      return isErr(t) ? t : t.length;
    },
    DATE: (args) => {
      if (!argCount(args, 3, 3)) return err('#VALUE!');
      const p = [];
      for (const a of args) {
        const x = intArg(a, ev);
        if (isErr(x)) return x;
        p.push(x);
      }
      const [y, m, d] = p;
      if (y < 1900 || y > 9999) return err('#NUM!');
      const months = y * 12 + (m - 1);
      const yy = Math.floor(months / 12);
      const serial = daysFromCivil(yy, months - yy * 12 + 1, 1) + (d - 1) - EPOCH;
      if (serial < SERIAL_MIN || serial > SERIAL_MAX) return err('#NUM!');
      return serial;
    },
    YEAR: (args) => datePart(args, 0),
    MONTH: (args) => datePart(args, 1),
    DAY: (args) => datePart(args, 2),
  };

  function side(args, left) {
    if (!argCount(args, 1, 2)) return err('#VALUE!');
    const t = toText(ev(args[0]));
    if (isErr(t)) return t;
    const n = args.length === 2 ? intArg(args[1], ev) : 1;
    if (isErr(n)) return n;
    if (n < 0) return err('#VALUE!');
    return left ? t.slice(0, n) : n === 0 ? '' : t.slice(-n);
  }

  function datePart(args, k) {
    if (!argCount(args, 1, 1)) return err('#VALUE!');
    let n = toNum(ev(args[0]));
    if (isErr(n)) return n;
    n = Math.floor(n);
    if (n < SERIAL_MIN || n > SERIAL_MAX) return err('#NUM!');
    return civilFromDays(n + EPOCH)[k];
  }

  // A tree's value in a value context (a range there is #VALUE!).
  function ev(n) {
    switch (n.k) {
      case 'num':
      case 'str':
      case 'bool':
        return n.v;
      case 'cell':
        return cellValue(n.c, n.r);
      case 'rect':
        return err('#VALUE!');
      case 'name':
        return err('#NAME?');
      case 'neg': {
        if (n.op === '+') return ev(n.a);
        const x = toNum(ev(n.a));
        return isErr(x) ? x : x === 0 ? 0 : -x;
      }
      case 'pct': {
        const x = toNum(ev(n.a));
        return isErr(x) ? x : x / 100;
      }
      case 'call': {
        // A call to a name that is not one of the functions is #NAME?, and its
        // arguments are never evaluated. (hasOwn: a name like TOSTRING must not
        // resolve through Object.prototype.)
        return Object.hasOwn(FUNCTIONS, n.name) ? FUNCTIONS[n.name](n.args) : err('#NAME?');
      }
      case 'bin': {
        const a = ev(n.a);
        const b = ev(n.b);
        return applyBin(n.op, a, b);
      }
      default:
        throw new Error('no node ' + n.k);
    }
  }

  // The first error met is the value: an operator returns its left operand's error
  // before looking at its right.
  function applyBin(op, a, b) {
    if (op === '&') {
      const s = toText(a);
      if (isErr(s)) return s;
      const t = toText(b);
      return isErr(t) ? t : s + t;
    }
    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      const o = compare(a, b);
      return op === '='
        ? o === 0
        : op === '<>'
          ? o !== 0
          : op === '<'
            ? o < 0
            : op === '>'
              ? o > 0
              : op === '<='
                ? o <= 0
                : o >= 0;
    }
    const x = toNum(a);
    if (isErr(x)) return x;
    const y = toNum(b);
    if (isErr(y)) return y;
    if (op === '+') return fin(x + y);
    if (op === '-') return fin(x - y);
    if (op === '*') return fin(x * y);
    if (op === '/') return y === 0 ? err('#DIV/0!') : fin(x / y);
    if (x === 0 && y === 0) return err('#NUM!');
    if (x === 0 && y < 0) return err('#DIV/0!');
    const p = Math.pow(x, y);
    return Number.isNaN(p) ? err('#NUM!') : fin(p);
  }

  return { cellValue };
}

// ---------------------------------------------------------------- dates
//
// Serials count days since the thirtieth of December 1899, so serial 61 is the
// first of March 1900 and every date from then on has Excel's serial (the proleptic
// Gregorian calendar). Conversion is the civil-from-days / days-from-civil pair.

const SERIAL_MIN = 61;
const SERIAL_MAX = 2958465;

function daysFromCivil(y, m, d) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const mp = m > 2 ? m - 3 : m + 9;
  const doy = Math.floor((153 * mp + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(z) {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp < 10 ? mp + 3 : mp - 9;
  return [m <= 2 ? y + 1 : y, m, d];
}

const EPOCH = daysFromCivil(1899, 12, 30);

// ---------------------------------------------------------------- answers

// A value as values.txt writes it: a number in JavaScript's shortest form (0 for
// minus zero), text as a JSON string, TRUE, FALSE, an error code, or 0 for blank.
function formatValue(v) {
  if (isErr(v)) return v.code;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'string') return JSON.stringify(v);
  if (v === null) return '0';
  return String(v === 0 ? 0 : v);
}

function evaluateWorkbook(text) {
  const cells = parseWorkbook(text);
  const circular = findCircular(cells);
  const { cellValue } = makeEvaluator(cells, circular);
  const lines = [];
  for (const x of cells) {
    if (x.formula) lines.push(`${x.ref}\t${formatValue(cellValue(x.c, x.r))}\n`);
  }
  return lines.join('');
}

// ---------------------------------------------------------------- main

for (const id of readdirSync(INPUT_DIR).sort()) {
  const text = readFileSync(join(INPUT_DIR, id, 'workbook.txt'), 'utf8');
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'values.txt'), evaluateWorkbook(text));
}
