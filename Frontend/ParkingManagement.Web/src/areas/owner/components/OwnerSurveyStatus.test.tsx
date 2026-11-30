import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { KybApplicationDto } from '@/types/ownerKyb';
import { OwnerSurveyStatus } from './OwnerSurveyStatus';

afterEach(cleanup);

const kyb = (over: Partial<KybApplicationDto>) =>
  ({ status: 'UnderReview', fieldSurveyAtUtc: '2026-12-01T02:00:00Z', ...over }) as KybApplicationDto;

describe('OwnerSurveyStatus', () => {
  it('shows the failed result and surveyor once recorded', () => {
    render(
      <OwnerSurveyStatus kyb={kyb({ fieldSurveyCompletedAtUtc: '2026-12-01T03:00:00Z', fieldSurveyPassed: false, fieldSurveyorName: 'Người Mẫu' })} />
    );
    expect(screen.getByText('Không đạt')).toBeTruthy();
    expect(screen.getByText(/người khảo sát Người Mẫu/)).toBeTruthy();
  });

  it('stays hidden for a draft', () => {
    const { container } = render(<OwnerSurveyStatus kyb={kyb({ status: 'Draft' })} />);
    expect(container.firstChild).toBeNull();
  });
});
