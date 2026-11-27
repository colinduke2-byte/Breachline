import { describe, expect, it } from 'vitest';
import { toLoadableUrl } from '@game/assets/manifest';

describe('toLoadableUrl (Phaser needs base64 data URIs)', () => {
  it('re-encodes URL-encoded SVG data URIs as base64, UTF-8 safe', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg">é</svg>';
    const out = toLoadableUrl(`data:image/svg+xml,${encodeURIComponent(svg)}`);
    expect(out.startsWith('data:image/svg+xml;base64,')).toBe(true);
    const bytes = Uint8Array.from(atob(out.split(',')[1]!), (c) => c.charCodeAt(0));
    expect(new TextDecoder().decode(bytes)).toBe(svg);
  });
  it('passes plain URLs and base64 URIs through', () => {
    expect(toLoadableUrl('/assets/a.svg')).toBe('/assets/a.svg');
    expect(toLoadableUrl('data:image/png;base64,AAAA')).toBe('data:image/png;base64,AAAA');
  });
});
