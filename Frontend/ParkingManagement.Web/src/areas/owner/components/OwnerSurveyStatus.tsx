import React from 'react';
import type { KybApplicationDto } from '@/types/ownerKyb';

const vn = (iso: string) => new Date(iso).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

/** Mục 6: chủ bãi xem lịch và kết quả khảo sát sau khi đã nộp (nháp chưa có gì để xem). */
export const OwnerSurveyStatus: React.FC<{ kyb: KybApplicationDto }> = ({ kyb }) => {
  if (kyb.status === 'Draft' || !kyb.fieldSurveyAtUtc) return null;
  const done = !!kyb.fieldSurveyCompletedAtUtc;
  const result = kyb.fieldSurveyPassed === true ? 'Đạt' : kyb.fieldSurveyPassed === false ? 'Không đạt' : done ? 'Đã khảo sát' : 'Chưa khảo sát';
  return (
    <section aria-label="Khảo sát thực địa" className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700">
      <h3 className="mb-1 text-sm font-bold text-slate-900">Khảo sát thực địa</h3>
      <p>Lịch hẹn: {vn(kyb.fieldSurveyAtUtc)}</p>
      <p>
        Kết quả: <strong>{result}</strong>
        {done && kyb.fieldSurveyorName ? ` · người khảo sát ${kyb.fieldSurveyorName}` : ''}
      </p>
      {kyb.fieldSurveyNote && <p>{done ? 'Biên bản' : 'Ghi chú'}: {kyb.fieldSurveyNote}</p>}
    </section>
  );
};
