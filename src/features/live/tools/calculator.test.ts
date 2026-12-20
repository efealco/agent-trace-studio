import { describe, expect, it } from 'vitest'
import { CalculatorError, evaluateExpression, tidyNumber } from './calculator'

describe('calculator', () => {
  it.each([
    ['1 + 2 * 3', 7],
    ['(1 + 2) * 3', 9],
    ['2 ^ 3 ^ 2', 512],
    ['-2^2', -4],
    ['(-2)^2', 4],
    ['10 % 4', 2],
    ['5!', 120],
    ['2pi', 2 * Math.PI],
    ['3(4 + 1)', 15],
    ['sqrt(16) + abs(-3)', 7],
    ['max(1, 7, 3) - min(4, 2)', 5],
    ['log(1000)', 3],
    ['log(8, 2)', 3],
    ['ln(e)', 1],
    ['round(3.14159, 2)', 3.14],
    ['4e7 * 1536 * 4 / 1024^3', 228.8818359375],
    ['2 ** 10', 1024],
    ['1_000_000 / 1e3', 1000],
    ['6 × 7 ÷ 2', 21],
  ])('%s = %d', (expr, expected) => {
    expect(evaluateExpression(expr)).toBeCloseTo(expected, 10)
  })

  it('tidies floating point noise', () => {
    expect(tidyNumber(evaluateExpression('0.1 + 0.2'))).toBe(0.3)
  })

  it.each([
    ['', 'Empty expression'],
    ['1 / 0', 'Division by zero'],
    ['2 +', 'Unexpected end'],
    ['(1 + 2', 'Expected ")"'],
    ['foo(1)', 'Unknown identifier "foo"'],
    ['alert(1)', 'Unknown identifier'],
    ['1; 2', 'Unexpected character'],
    ['sqrt', 'must be called'],
    ['pow(2)', 'takes 2 arguments'],
    ['10^400', 'not finite'],
    ['sqrt(-1)', 'not a number'],
    ['(-1)!', 'factorial'],
  ])('rejects %j', (expr, message) => {
    expect(() => evaluateExpression(expr)).toThrow(CalculatorError)
    expect(() => evaluateExpression(expr)).toThrow(message)
  })

  it('never evaluates JavaScript', () => {
    expect(() => evaluateExpression('constructor.constructor("return 1")()')).toThrow(
      CalculatorError,
    )
    expect(() => evaluateExpression('"a"')).toThrow(CalculatorError)
  })

  it('guards length and nesting depth', () => {
    expect(() => evaluateExpression('1+'.repeat(300) + '1')).toThrow('longer than')
    expect(() => evaluateExpression('('.repeat(100) + '1' + ')'.repeat(100))).toThrow('nested')
  })
})
