import { describe, expect, it, vi } from 'vitest';
import { scanCitizenCard } from './citizenCardQr';

const h = vi.hoisted(() => ({ read: vi.fn(), prepare: vi.fn() }));
vi.mock('zxing-wasm/reader', () => ({ readBarcodes: h.read, prepareZXingModule: h.prepare }));

// Dữ liệu giả hoàn toàn (không phải thẻ thật).
const FAKE = '079090001234||Nguyễn Văn Mẫu|20051990|Nam|Số 1 Đường Giả, Phường Mẫu, TP. Thử|01062021';
const file = new File(['x'], 'front.jpg', { type: 'image/jpeg' });

describe('scanCitizenCard', () => {
  it('decodes the QR bytes as UTF-8 and serves the wasm from this site', async () => {
    h.read.mockResolvedValue([{ bytes: new TextEncoder().encode(FAKE) }]);
    const result = await scanCitizenCard(file);
    expect(result.status === 'ok' && result.card.fullName).toBe('Nguyễn Văn Mẫu');
    const { locateFile } = h.prepare.mock.calls[0][0].overrides;
    expect(locateFile('zxing_reader.wasm', 'https://cdn.example/')).not.toContain('cdn.example');
  });

  it('reports notFound when there is no QR or the decoder fails', async () => {
    h.read.mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('wasm'));
    expect(await scanCitizenCard(file)).toEqual({ status: 'notFound' });
    expect(await scanCitizenCard(file)).toEqual({ status: 'notFound' });
  });
});
