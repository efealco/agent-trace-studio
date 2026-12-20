/**
 * Safe arithmetic evaluator for the `calculator` tool.
 *
 * A small tokenizer + precedence-climbing parser. It never calls `eval` or
 * `Function`: the only things an expression can do are the operators, the
 * constants and the whitelisted functions below.
 *
 * Grammar (highest precedence last):
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/' | '%') unary)*        (implicit multiplication: `2pi`, `3(4+1)`)
 *   unary   := ('+' | '-') unary | power
 *   power   := postfix ('^' unary)?                     (right associative, `-2^2 = -4`)
 *   postfix := primary '!'*
 *   primary := number | constant | func '(' args ')' | '(' expr ')'
 */

type Token =
  | { type: 'num'; value: number; pos: number }
  | { type: 'id'; value: string; pos: number }
  | { type: 'op'; value: string; pos: number }

const FUNCTIONS: Record<string, { arity: [number, number]; fn: (...a: number[]) => number }> = {
  sqrt: { arity: [1, 1], fn: Math.sqrt },
  cbrt: { arity: [1, 1], fn: Math.cbrt },
  abs: { arity: [1, 1], fn: Math.abs },
  exp: { arity: [1, 1], fn: Math.exp },
  ln: { arity: [1, 1], fn: Math.log },
  log: {
    arity: [1, 2],
    fn: (x, base) => (base === undefined ? Math.log10(x) : Math.log(x) / Math.log(base)),
  },
  log2: { arity: [1, 1], fn: Math.log2 },
  log10: { arity: [1, 1], fn: Math.log10 },
  sin: { arity: [1, 1], fn: Math.sin },
  cos: { arity: [1, 1], fn: Math.cos },
  tan: { arity: [1, 1], fn: Math.tan },
  asin: { arity: [1, 1], fn: Math.asin },
  acos: { arity: [1, 1], fn: Math.acos },
  atan: { arity: [1, 1], fn: Math.atan },
  floor: { arity: [1, 1], fn: Math.floor },
  ceil: { arity: [1, 1], fn: Math.ceil },
  round: {
    arity: [1, 2],
    fn: (x, digits = 0) => {
      const f = 10 ** digits
      return Math.round(x * f) / f
    },
  },
  min: { arity: [1, 64], fn: Math.min },
  max: { arity: [1, 64], fn: Math.max },
  pow: { arity: [2, 2], fn: Math.pow },
}

const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI }

export const CALCULATOR_FUNCTIONS = Object.keys(FUNCTIONS)
export const CALCULATOR_CONSTANTS = Object.keys(CONSTANTS)

export class CalculatorError extends Error {
  override name = 'CalculatorError'
}

const MAX_LENGTH = 500
const MAX_DEPTH = 64

function tokenize(src: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]!
    if (/\s/.test(c)) {
      i++
      continue
    }
    const num = /^(?:\d[\d_]*(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i.exec(src.slice(i))
    if (num) {
      tokens.push({ type: 'num', value: Number(num[0].replaceAll('_', '')), pos: i })
      i += num[0].length
      continue
    }
    const id = /^[a-z][a-z0-9]*/i.exec(src.slice(i))
    if (id) {
      tokens.push({ type: 'id', value: id[0].toLowerCase(), pos: i })
      i += id[0].length
      continue
    }
    if (c === '*' && src[i + 1] === '*') {
      tokens.push({ type: 'op', value: '^', pos: i })
      i += 2
      continue
    }
    if ('+-*/%^()!,×÷'.includes(c)) {
      tokens.push({ type: 'op', value: c === '×' ? '*' : c === '÷' ? '/' : c, pos: i })
      i++
      continue
    }
    throw new CalculatorError(`Unexpected character "${c}" at position ${i + 1}`)
  }
  return tokens
}

function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0)
    throw new CalculatorError('factorial needs a non-negative integer')
  if (n > 170) return Infinity
  let r = 1
  for (let k = 2; k <= n; k++) r *= k
  return r
}

class Parser {
  private i = 0
  private depth = 0
  constructor(private readonly tokens: Token[]) {}

  parse(): number {
    if (this.tokens.length === 0) throw new CalculatorError('Empty expression')
    const value = this.expr()
    const extra = this.peek()
    if (extra) throw new CalculatorError(`Unexpected "${extra.value}" at position ${extra.pos + 1}`)
    return value
  }

  private peek(): Token | undefined {
    return this.tokens[this.i]
  }
  private isOp(value: string): boolean {
    const t = this.peek()
    return t?.type === 'op' && t.value === value
  }
  private expect(value: string): void {
    if (!this.isOp(value)) {
      const t = this.peek()
      throw new CalculatorError(
        t ? `Expected "${value}" at position ${t.pos + 1}` : `Expected "${value}" at end of input`,
      )
    }
    this.i++
  }
  private enter(): void {
    if (++this.depth > MAX_DEPTH) throw new CalculatorError('Expression is nested too deeply')
  }

  private expr(): number {
    this.enter()
    let left = this.term()
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.tokens[this.i++]!.value
      const right = this.term()
      left = op === '+' ? left + right : left - right
    }
    this.depth--
    return left
  }

  private term(): number {
    let left = this.unary()
    for (;;) {
      if (this.isOp('*') || this.isOp('/') || this.isOp('%')) {
        const op = this.tokens[this.i++]!.value
        const right = this.unary()
        if ((op === '/' || op === '%') && right === 0) throw new CalculatorError('Division by zero')
        left = op === '*' ? left * right : op === '/' ? left / right : left % right
        continue
      }
      // Implicit multiplication: `2pi`, `3(1+2)`, `(1+2)(3+4)`, `2 sqrt(9)`.
      const t = this.peek()
      if (t && (t.type === 'id' || t.type === 'num' || (t.type === 'op' && t.value === '('))) {
        left *= this.unary()
        continue
      }
      return left
    }
  }

  private unary(): number {
    if (this.isOp('-') || this.isOp('+')) {
      const op = this.tokens[this.i++]!.value
      this.enter()
      const v = this.unary()
      this.depth--
      return op === '-' ? -v : v
    }
    return this.power()
  }

  private power(): number {
    const base = this.postfix()
    if (this.isOp('^')) {
      this.i++
      this.enter()
      const exp = this.unary()
      this.depth--
      return base ** exp
    }
    return base
  }

  private postfix(): number {
    let v = this.primary()
    while (this.isOp('!')) {
      this.i++
      v = factorial(v)
    }
    return v
  }

  private primary(): number {
    const t = this.peek()
    if (!t) throw new CalculatorError('Unexpected end of expression')
    if (t.type === 'num') {
      this.i++
      return t.value
    }
    if (t.type === 'op' && t.value === '(') {
      this.i++
      const v = this.expr()
      this.expect(')')
      return v
    }
    if (t.type === 'id') {
      this.i++
      const fn = FUNCTIONS[t.value]
      if (fn && this.isOp('(')) {
        this.i++
        const args: number[] = []
        if (!this.isOp(')')) {
          args.push(this.expr())
          while (this.isOp(',')) {
            this.i++
            args.push(this.expr())
          }
        }
        this.expect(')')
        const [min, max] = fn.arity
        if (args.length < min || args.length > max) {
          throw new CalculatorError(
            `${t.value}() takes ${min === max ? min : `${min}-${max}`} argument${max === 1 ? '' : 's'}, got ${args.length}`,
          )
        }
        return fn.fn(...args)
      }
      if (t.value in CONSTANTS) return CONSTANTS[t.value]!
      if (fn) throw new CalculatorError(`${t.value} must be called like ${t.value}(x)`)
      throw new CalculatorError(`Unknown identifier "${t.value}"`)
    }
    throw new CalculatorError(`Unexpected "${t.value}" at position ${t.pos + 1}`)
  }
}

/** Evaluate an arithmetic expression. Throws `CalculatorError` on invalid input. */
export function evaluateExpression(expression: string): number {
  if (expression.length > MAX_LENGTH) {
    throw new CalculatorError(`Expression is longer than ${MAX_LENGTH} characters`)
  }
  const value = new Parser(tokenize(expression)).parse()
  if (Number.isNaN(value)) throw new CalculatorError('Result is not a number')
  if (!Number.isFinite(value)) throw new CalculatorError('Result is not finite')
  return value
}

/** Round away floating point noise for display (`0.1 + 0.2` -> `0.3`). */
export function tidyNumber(n: number): number {
  return Number.parseFloat(n.toPrecision(12))
}
