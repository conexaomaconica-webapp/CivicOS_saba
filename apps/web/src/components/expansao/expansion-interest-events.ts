'use client';

import type { ExpansionInterestType } from './ExpansionInterestForm';

export const EXPANSION_SELECT_INTEREST_EVENT = 'expansion:select-interest';

export function dispatchSelectExpansionInterest(interest: ExpansionInterestType): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<ExpansionInterestType>(EXPANSION_SELECT_INTEREST_EVENT, { detail: interest }));
  const el = document.getElementById('interesse');
  if (el) {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

