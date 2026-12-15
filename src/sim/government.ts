import type { GovType, Spending } from './state';

/** Properties of each form of government. */
export interface GovProps {
  label: string;
  tax: number;          // customary tax share (scaled up with era)
  taxEff: number;       // collection efficiency
  admin: number;        // multiplier on administrative reach
  research: number;
  stability: number;    // baseline stability bonus
  satisfaction: number; // baseline satisfaction effect
  inequality: number;   // baseline inequality
  militarism: number;   // propensity for war (phase 4)
  participation: number;// political inclusion 0..1
  spend: Spending;      // default budget shares
}
const sp = (military: number, education: number, health: number, infrastructure: number, administration: number, welfare: number): Spending =>
  ({ military, education, health, infrastructure, administration, welfare });

export const GOVS: Record<GovType, GovProps> = {
  tribal: { label: 'Tribal confederation', tax: 0.04, taxEff: 0.5, admin: 0.8, research: 0.9, stability: 0.1, satisfaction: 0.02, inequality: 0.15, militarism: 0.5, participation: 0.5, spend: sp(0.45, 0.02, 0.05, 0.25, 0.2, 0.03) },
  chiefdom: { label: 'Chiefdom', tax: 0.06, taxEff: 0.6, admin: 1.0, research: 0.95, stability: 0.06, satisfaction: 0, inequality: 0.3, militarism: 0.55, participation: 0.2, spend: sp(0.45, 0.02, 0.04, 0.25, 0.22, 0.02) },
  monarchy: { label: 'Monarchy', tax: 0.1, taxEff: 0.72, admin: 1.25, research: 1.0, stability: 0.08, satisfaction: 0, inequality: 0.45, militarism: 0.5, participation: 0.1, spend: sp(0.42, 0.04, 0.05, 0.2, 0.26, 0.03) },
  empire: { label: 'Empire', tax: 0.12, taxEff: 0.78, admin: 1.6, research: 1.0, stability: 0.03, satisfaction: -0.03, inequality: 0.5, militarism: 0.65, participation: 0.08, spend: sp(0.48, 0.04, 0.04, 0.18, 0.24, 0.02) },
  republic: { label: 'Republic', tax: 0.12, taxEff: 0.85, admin: 1.25, research: 1.15, stability: 0.05, satisfaction: 0.04, inequality: 0.4, militarism: 0.4, participation: 0.45, spend: sp(0.3, 0.1, 0.08, 0.25, 0.2, 0.07) },
  democracy: { label: 'Democracy', tax: 0.22, taxEff: 0.95, admin: 1.35, research: 1.2, stability: 0.1, satisfaction: 0.07, inequality: 0.32, militarism: 0.25, participation: 0.9, spend: sp(0.12, 0.2, 0.2, 0.15, 0.1, 0.23) },
  oligarchy: { label: 'Oligarchy', tax: 0.1, taxEff: 0.82, admin: 1.2, research: 1.1, stability: 0.02, satisfaction: -0.04, inequality: 0.6, militarism: 0.45, participation: 0.15, spend: sp(0.35, 0.08, 0.05, 0.28, 0.2, 0.04) },
  theocracy: { label: 'Theocracy', tax: 0.12, taxEff: 0.75, admin: 1.1, research: 0.85, stability: 0.1, satisfaction: 0.02, inequality: 0.42, militarism: 0.5, participation: 0.15, spend: sp(0.3, 0.12, 0.08, 0.15, 0.25, 0.1) },
  authoritarian: { label: 'Authoritarian state', tax: 0.2, taxEff: 0.85, admin: 1.4, research: 1.0, stability: 0.06, satisfaction: -0.07, inequality: 0.5, militarism: 0.75, participation: 0.05, spend: sp(0.4, 0.1, 0.08, 0.2, 0.17, 0.05) },
  socialist: { label: 'Socialist state', tax: 0.35, taxEff: 0.85, admin: 1.3, research: 1.05, stability: 0.04, satisfaction: -0.01, inequality: 0.18, militarism: 0.5, participation: 0.3, spend: sp(0.25, 0.18, 0.17, 0.2, 0.1, 0.1) },
  federation: { label: 'Federation', tax: 0.24, taxEff: 0.9, admin: 1.9, research: 1.15, stability: 0.07, satisfaction: 0.05, inequality: 0.35, militarism: 0.3, participation: 0.75, spend: sp(0.15, 0.18, 0.18, 0.18, 0.12, 0.19) },
};
export const GOV_TYPES = Object.keys(GOVS) as GovType[];
export const eraTaxFactor = (era: number) => Math.max(0.55, Math.min(1.45, 0.55 + era * 0.09));
