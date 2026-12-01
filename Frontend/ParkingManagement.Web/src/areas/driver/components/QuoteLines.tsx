import React from 'react';
import type { PriceQuoteDto } from '@/types/booking';

const vnd = (n: number) => `${n.toLocaleString('vi-VN')} đ`;

/** Các dòng báo giá do PaymentService trả về. */
export const QuoteLines: React.FC<{ quote: PriceQuoteDto }> = ({ quote }) => (
  <div className="space-y-1 text-xs">
    {quote.isWithinGracePeriod && <p className="text-emerald-700 font-medium">Trong thời gian miễn phí.</p>}
    {(quote.lines ?? []).map((line, i) => (
      <div key={`${line.description}-${i}`} className="flex justify-between gap-3 text-slate-500">
        <span>
          {line.description}
          {line.blocks > 1 ? ` (${line.blocks} × ${vnd(line.unitPrice)})` : ''}
        </span>
        <span className="font-semibold text-slate-800 whitespace-nowrap">{vnd(line.amount)}</span>
      </div>
    ))}
    {quote.multiplier !== 1 && (
      <div className="flex justify-between text-slate-500">
        <span>Hệ số ngày / loại xe</span>
        <span className="font-semibold text-slate-800">×{quote.multiplier}</span>
      </div>
    )}
    <div className="flex justify-between text-slate-600">
      <span>Phí đỗ xe</span>
      <span className="font-bold text-slate-900">{vnd(quote.finalAmount)}</span>
    </div>
  </div>
);
