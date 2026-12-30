import { describe, expect, it } from 'vitest'
import { parseCSV } from './batchRunner'

describe('CSV parser unterminated quote', () => {
  it('keeps the quoted payload and reports the line of the open quote', () => {
    expect(parseCSV('name,notes\n"Ada, Lovelace')).toEqual({
      rows: [['name', 'notes'], ['Ada, Lovelace']],
      error: 'the quote opened on line 2 is never closed.',
    })
  })

  it('counts line breaks inside earlier quoted cells', () => {
    expect(parseCSV('"a\nb"\nc\n"d\ne').error).toBe('the quote opened on line 4 is never closed.')
  })

  it('reports no error for quoted commas, quotes and line breaks', () => {
    const parsed = parseCSV('"a, ""b""\nc",d\n')
    expect(parsed.rows).toEqual([['a, "b"\nc', 'd']])
    expect(parsed.error).toBeUndefined()
  })
})
