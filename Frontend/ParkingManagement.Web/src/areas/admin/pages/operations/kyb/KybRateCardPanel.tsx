import React from 'react';
import type { RateCardDto } from '@/types/adminLots';
import { rateCardPhase } from '@/utils/rateCardPhase';
import { Panel } from '../../../components/Panel';
import { DetailList, DetailRow } from '../../../components/DetailRow';
import { StatusIndicator } from '../../../components/StatusIndicator';
import { formatDate, formatVnd } from '../../../utils/format';

/** Bảng giá Admin xét cùng hồ sơ: đang hiệu lực, hoặc sắp áp dụng (chưa duyệt được vì tài xế chưa báo giá được). */
export const pickReviewRateCard = (cards: RateCardDto[]): RateCardDto | null =>
  cards.find((c) => rateCardPhase(c) === 'current') ?? cards.find((c) => rateCardPhase(c) === 'scheduled') ?? null;

/** Lý do chặn duyệt về bảng giá (null = có bảng giá đang hiệu lực). */
export const rateCardBlocker = (cards: RateCardDto[]): string | null => {
  const card = pickReviewRateCard(cards);
  if (card && rateCardPhase(card) === 'current') return null;
  return card
    ? `Bảng giá RC-#${card.id} chỉ hiệu lực từ ${formatDate(card.effectiveFromUtc)} – nhờ chủ bãi lập bảng giá "Áp dụng ngay" hoặc chờ tới ngày đó.`
    : 'Bãi chưa có bảng giá đang hiệu lực.';
};

const minutes = (m: number | null) => (m === null ? 'onwards' : m % 60 === 0 ? `${m / 60} h` : `${m} min`);

export const KybRateCardPanel: React.FC<{ cards: RateCardDto[] | null }> = ({ cards }) => {
  const card = cards ? pickReviewRateCard(cards) : null;
  const phase = card ? rateCardPhase(card) : null;
  return (
    <Panel title="Rate card" description="Prices drivers are quoted once the lot goes live (US-055 AC2)">
      {cards === null ? (
        <p className="adm-type-body-small text-(--admin-text-secondary)">Loading…</p>
      ) : !card ? (
        <StatusIndicator tone="warning" label="The owner has not created a rate card" />
      ) : (
        <DetailList>
          <DetailRow label="Rate card">{`RC-#${card.id} · ${card.name}`}</DetailRow>
          <DetailRow label="Status">
            <StatusIndicator
              tone={phase === 'current' ? 'success' : 'warning'}
              label={phase === 'current' ? 'In effect' : `Starts ${formatDate(card.effectiveFromUtc)}`}
            />
          </DetailRow>
          {card.rules.map((r) => (
            <DetailRow key={r.id} label={`${r.vehicleType} ${minutes(r.fromMinute)} – ${minutes(r.toMinute)}`}>
              {`${formatVnd(r.pricePerBlock)} / ${r.blockMinutes} min`}
            </DetailRow>
          ))}
          <DetailRow label="Overnight surcharge">{formatVnd(card.overnightSurcharge)}</DetailRow>
          <DetailRow label="Daily cap">{card.maxDailyAmount === null ? '—' : formatVnd(card.maxDailyAmount)}</DetailRow>
          <DetailRow label="Weekend / holiday">{`×${card.weekendMultiplier} / ×${card.holidayMultiplier}`}</DetailRow>
        </DetailList>
      )}
    </Panel>
  );
};
