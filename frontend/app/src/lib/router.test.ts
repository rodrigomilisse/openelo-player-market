import { describe, expect, it } from 'vitest';
import { parse } from './router';

describe('parse', () => {
  it('reads the plain routes and ids', () => {
    expect(parse('')).toEqual({ page: 'week' });
    expect(parse('#portfolio')).toEqual({ page: 'portfolio' });
    expect(parse('#player-abc')).toEqual({ page: 'player', id: 'abc' });
    expect(parse('#compare-a--b')).toEqual({ page: 'compare', id: 'a', id2: 'b' });
  });
  it('shows "doesn\'t exist" for a link that is not valid percent-encoding instead of throwing', () => {
    expect(() => parse('#player-%E0%A4%A')).not.toThrow();
    expect(parse('#%')).toEqual({ page: 'notfound' });
  });
});
