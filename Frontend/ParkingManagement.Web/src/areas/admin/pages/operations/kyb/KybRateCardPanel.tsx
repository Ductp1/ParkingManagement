import React from 'react';
import { tr } from '@/i18n';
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
    ? tr('The rate card “{0}” only starts on {1} – ask the owner to create one that applies now, or wait until that date.', card.name, formatDate(card.effectiveFromUtc))
    : tr('The lot has no rate card in effect.');
};

const minutes = (m: number | null) => (m === null ? 'onwards' : m % 60 === 0 ? `${m / 60} h` : tr('{0} min', m));

export const KybRateCardPanel: React.FC<{ cards: RateCardDto[] | null }> = ({ cards }) => {
  const card = cards ? pickReviewRateCard(cards) : null;
  const phase = card ? rateCardPhase(card) : null;
  return (
    <Panel title={tr('Rate card')} description={tr('Prices drivers are quoted once the lot goes live (US-055 AC2)')}>
      {cards === null ? (
        <p className="adm-type-body-small text-(--admin-text-secondary)">{tr('Loading…')}</p>
      ) : !card ? (
        <StatusIndicator tone="warning" label={tr('The owner has not created a rate card')} />
      ) : (
        <DetailList>
          <DetailRow label={tr('Rate card')}>{card.name}</DetailRow>
          <DetailRow label={tr('Status')}>
            <StatusIndicator
              tone={phase === 'current' ? 'success' : 'warning'}
              label={phase === 'current' ? tr('In effect') : tr('Starts {0}', formatDate(card.effectiveFromUtc))}
            />
          </DetailRow>
          {card.rules.map((r) => (
            <DetailRow key={r.id} label={`${r.vehicleType} ${minutes(r.fromMinute)} – ${minutes(r.toMinute)}`}>
              {tr('{0} / {1} min', formatVnd(r.pricePerBlock), r.blockMinutes)}
            </DetailRow>
          ))}
          <DetailRow label={tr('Overnight surcharge')}>{formatVnd(card.overnightSurcharge)}</DetailRow>
          <DetailRow label={tr('Daily cap')}>{card.maxDailyAmount === null ? '—' : formatVnd(card.maxDailyAmount)}</DetailRow>
          <DetailRow label={tr('Weekend / holiday')}>{`×${card.weekendMultiplier} / ×${card.holidayMultiplier}`}</DetailRow>
        </DetailList>
      )}
    </Panel>
  );
};
