import { readHttpFailure } from './httpFailure';

// An axios-style rejection: the failure response hangs off `err.response`, and
// the server envelope is `err.response.data`. `httpError` builds that shape;
// `bare` is anything thrown that is not an HTTP response at all.
const httpError = (status, data) => ({ isAxiosError: true, response: { status, data } });
const bare = (message) => Object.assign(new Error(message), { code: 'ERR_NETWORK' });

// One table proves totality: the reader returns { message, code, status } for
// every row and throws on none. The first two rows are the two envelopes the
// server emits (ADR 0032): a codeless refusal and a code beside its sentence.
const rows = [
  {
    name: 'envelope: a codeless refusal ({ error } holds the sentence)',
    input: httpError(423, { error: 'This team is locked.' }),
    expected: { message: 'This team is locked.', code: undefined, status: 423 },
  },
  {
    name: 'envelope: a code beside its sentence ({ code, message }, a requestId riding along)',
    input: httpError(429, { code: 'RATE_LIMITED', message: 'Too many requests', requestId: 'r-1' }),
    expected: { message: 'Too many requests', code: 'RATE_LIMITED', status: 429 },
  },
  {
    name: 'no response at all (cancelled or network-level failure)',
    input: bare('canceled'),
    expected: { message: undefined, code: undefined, status: undefined },
  },
  {
    name: 'a non-HTTP throw (a plain Error)',
    input: new Error('boom'),
    expected: { message: undefined, code: undefined, status: undefined },
  },
  {
    name: 'an HTML error page from the edge (body is a string, not an object)',
    input: httpError(502, '<html><body>502 Bad Gateway</body></html>'),
    expected: { message: undefined, code: undefined, status: 502 },
  },
  {
    name: 'a body whose fields are objects, not strings (rule 4)',
    input: httpError(500, { error: { nested: true }, message: { also: 'obj' }, code: ['x'] }),
    expected: { message: undefined, code: undefined, status: 500 },
  },
  {
    name: 'an empty envelope',
    input: httpError(500, {}),
    expected: { message: undefined, code: undefined, status: 500 },
  },
  {
    name: 'an envelope carrying only a requestId (no message, no code, no error)',
    input: httpError(500, { requestId: 'r-2' }),
    expected: { message: undefined, code: undefined, status: 500 },
  },
  {
    name: 'null',
    input: null,
    expected: { message: undefined, code: undefined, status: undefined },
  },
  {
    name: 'undefined',
    input: undefined,
    expected: { message: undefined, code: undefined, status: undefined },
  },
];

describe('readHttpFailure', () => {
  it.each(rows)('is total for: $name', ({ input, expected }) => {
    let result;
    expect(() => {
      result = readHttpFailure(input);
    }).not.toThrow();
    expect(result).toEqual(expected);
  });

  it('never invents a fallback sentence: an absent message stays absent', () => {
    expect(readHttpFailure(httpError(500, {})).message).toBeUndefined();
    expect(readHttpFailure(bare('x')).message).toBeUndefined();
  });

  // ADR 0032, #3580: the two retired envelopes get no special reading.
  it('no longer reads a code out of `error` beside a message (retired { error: <code>, message })', () => {
    const result = readHttpFailure(httpError(423, { error: 'TEAM_LOCKED', message: 'This team is locked.' }));
    expect(result.code).toBeUndefined();
  });

  it('no longer reads the sentence out of `error` beside a code (retired { error: <sentence>, code })', () => {
    const result = readHttpFailure(httpError(404, { error: 'That draft has no market.', code: 'DRAFT_NO_MARKET' }));
    expect(result.message).toBeUndefined();
  });
});
