import {
  encodeSettingsChangedPayload,
  parseSettingsChangedPayload,
} from './settings-revision-notify';

describe('settings revision notify payload', () => {
  it('round-trips a revision and treats empty payloads as wake', () => {
    expect(encodeSettingsChangedPayload(42)).toBe('{"revision":42}');
    expect(parseSettingsChangedPayload('{"revision":42}')).toBe(42);
    expect(parseSettingsChangedPayload('')).toBe('wake');
    expect(parseSettingsChangedPayload(null)).toBe('wake');
    expect(parseSettingsChangedPayload('not-json')).toBe('wake');
    expect(parseSettingsChangedPayload('{"revision":"1"}')).toBe('wake');
  });
});
