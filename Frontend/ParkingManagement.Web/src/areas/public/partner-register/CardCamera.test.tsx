import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCardCamera } from './CardCamera';

const stop = vi.fn();
const getUserMedia = vi.fn();

beforeEach(() => {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  getUserMedia.mockResolvedValue({ getTracks: () => [{ stop }] });
  // jsdom không phát video / vẽ canvas.
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1920);
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(1080);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((done) => done(new Blob(['x'], { type: 'image/jpeg' })));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  stop.mockReset();
  getUserMedia.mockReset();
});

function setup() {
  const onCapture = vi.fn();
  const hook = renderHook(() => useCardCamera(onCapture));
  const view = render(<div />);
  act(() => hook.result.current.open(['idCardFront', 'idCardBack']));
  const redraw = () => view.rerender(<div>{hook.result.current.dialog}</div>);
  redraw();
  return { onCapture, hook, redraw };
}

describe('useCardCamera', () => {
  it('takes the front then the back, allows a retake and releases the camera when done', async () => {
    const { onCapture, hook, redraw } = setup();

    fireEvent.click(await screen.findByRole('button', { name: 'Chụp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Chụp lại' }));
    expect(onCapture).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Chụp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dùng ảnh này' }));

    expect(screen.getByText('Chụp CCCD – mặt sau (2/2)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Chụp' }));
    fireEvent.click(screen.getByRole('button', { name: 'Dùng ảnh này' }));
    redraw();

    expect(onCapture.mock.calls.map(([side, file]) => [side, file.type, /^cccd-mat-(truoc|sau)-\d+\.jpg$/.test(file.name)])).toEqual([
      ['idCardFront', 'image/jpeg', true],
      ['idCardBack', 'image/jpeg', true],
    ]);
    expect(hook.result.current.dialog).toBeNull();
    expect(stop).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('offers a file picker that opens the phone camera when the camera is blocked', async () => {
    getUserMedia.mockRejectedValue(new Error('NotAllowedError'));
    setup();

    expect((await screen.findByRole('alert')).textContent).toContain('Không mở được camera');
    const input = screen.getByLabelText('Chọn hoặc chụp ảnh') as HTMLInputElement;
    expect(input.getAttribute('capture')).toBe('environment');
    fireEvent.change(input, { target: { files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] } });
    expect(screen.getByRole('button', { name: 'Dùng ảnh này' })).toBeTruthy();
  });
});
