import { tr } from '@/i18n';
/** Sub-tabs Gate Activity (Figma "Sub-tabs": Sessions / Devices / Shifts). */
export const GATE_BASE = '/admin/operations/gate-activity';

export const GATE_SUB_TABS = [
  { label: tr('Sessions'), to: GATE_BASE },
  { label: tr('Devices'), to: `${GATE_BASE}/devices` },
  { label: tr('Shifts'), to: `${GATE_BASE}/shifts` },
];
