import { afterEach, describe, expect, it, vi } from 'vitest';
import { NEW_TABLE_HREF } from '@/components/game-over';
import { isNative, leaveToAppHome } from './native';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('native home leave (web / node)', () => {
  it('isNative is false without the Capacitor bridge', () => {
    vi.stubGlobal('window', {});
    expect(isNative()).toBe(false);
  });

  it('isNative is true when WKWebView reports a native platform', () => {
    vi.stubGlobal('window', { Capacitor: { isNativePlatform: () => true } });
    expect(isNative()).toBe(true);
  });

  it('leaveToAppHome lands on / by default', () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    leaveToAppHome();
    expect(assign).toHaveBeenCalledWith('/');
  });

  it('leaveToAppHome can land on the new-table create flow', () => {
    const assign = vi.fn();
    vi.stubGlobal('window', { location: { assign } });
    leaveToAppHome(NEW_TABLE_HREF);
    expect(assign).toHaveBeenCalledWith(NEW_TABLE_HREF);
  });

  it('leaveToAppHome is a no-op without window', () => {
    vi.stubGlobal('window', undefined);
    expect(() => leaveToAppHome(NEW_TABLE_HREF)).not.toThrow();
  });
});
