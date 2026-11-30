import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useDraftAutosave } from './useDraftAutosave';

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

type Props = { scope: number; value: string; loaded: boolean; enabled?: boolean };
const setup = (save = vi.fn().mockResolvedValue(undefined)) => {
  const hook = renderHook(({ enabled = true, ...p }: Props) => useDraftAutosave({ ...p, enabled, save }), {
    initialProps: { scope: 1, value: '', loaded: false } as Props,
  });
  return { save, hook };
};

describe('useDraftAutosave', () => {
  it('does not save what was just loaded, then saves each change against the saved value', () => {
    const { save, hook } = setup();
    hook.rerender({ scope: 1, value: 'từ server', loaded: true });
    act(() => vi.advanceTimersByTime(1000));
    expect(save).not.toHaveBeenCalled();

    hook.rerender({ scope: 1, value: 'tệp mới', loaded: true });
    act(() => vi.advanceTimersByTime(1000));
    expect(save.mock.calls).toEqual([['tệp mới', 'từ server']]);
  });

  it('flushes a pending change when the page is left', () => {
    const { save, hook } = setup();
    hook.rerender({ scope: 1, value: 'a', loaded: true });
    hook.rerender({ scope: 1, value: 'b', loaded: true });
    hook.unmount();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('never writes one lot into another, nor saves a locked application', () => {
    const { save, hook } = setup();
    hook.rerender({ scope: 1, value: 'bãi 1', loaded: true });
    hook.rerender({ scope: 2, value: 'bãi 1', loaded: true });
    hook.rerender({ scope: 2, value: 'bãi 1', loaded: false });
    hook.rerender({ scope: 2, value: 'bãi 2', loaded: true });
    hook.rerender({ scope: 2, value: 'sửa khi khóa', loaded: true, enabled: false });
    act(() => vi.advanceTimersByTime(1000));
    hook.unmount();
    expect(save).not.toHaveBeenCalled();
  });
});
