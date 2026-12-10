import { describe, expect, it, vi } from 'vitest';
import { downloadDerBase64, readFileAsDerBase64 } from './certificatesApi';

describe('certificatesApi helpers', () => {
  it('encodes a file as base64 DER', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'a.cer', { type: 'application/pkix-cert' });
    await expect(readFileAsDerBase64(file)).resolves.toBe('AQID');
  });

  it('downloads decoded DER bytes', () => {
    const clicks: { href?: string; download?: string }[] = [];
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      createObjectURL,
      revokeObjectURL,
    });
    const link = document.createElement('a');
    const click = vi.spyOn(link, 'click').mockImplementation(() => {
      clicks.push({ href: link.href, download: link.download });
    });
    const createElement = vi.spyOn(document, 'createElement').mockReturnValue(link);

    downloadDerBase64('AQID', 'test.cer');

    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    expect(clicks[0]?.download).toBe('test.cer');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
    createElement.mockRestore();
    click.mockRestore();
    vi.unstubAllGlobals();
  });
});
