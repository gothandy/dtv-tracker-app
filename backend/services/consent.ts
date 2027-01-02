/** Privacy and Photo are independent agreements. Only the current Record can
 * be renewed. Earlier agreements remain evidence if the address changes back. */
import { currentConsentTerms, type ConsentType } from '../../types/record-form';
import type { SharePointRecord } from '../../types/sharepoint';
import type { SessionData } from 'express-session';
import { parseEmails } from './data-layer';
import { recordDay, recordStateName } from './records';

export function consentEmails(user: SessionData['user'], raw?: string): string[] {
  if (!user) return [];
  const addresses = [...new Set(parseEmails(raw))];
  if (user.role !== 'selfservice') return addresses;
  const verified = user.email.trim().toLowerCase();
  return addresses.includes(verified) ? [verified] : [];
}

export function validateConsentForm(body: Record<string, unknown>, addresses: string[]) {
  if (body.privacyConsent !== true) return 'Privacy consent is required.';
  if (typeof body.photoConsent !== 'boolean') return 'Please provide a photo consent answer.';
  if (!addresses.length) return 'Check the email address on this Profile before collecting consent.';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  if (!addresses.includes(email)) return 'Choose an email address for this Profile.';
  if (body.terms !== currentConsentTerms) return 'The terms have changed. Reload the form before saving.';
  return { email, terms: currentConsentTerms, photo: body.photoConsent };
}

export interface ConsentAnswer {
  type: ConsentType;
  state: 'Accept' | 'Decline';
  date: string;
  email: string;
  terms: string;
}

/** A new answer can only refresh or close a matching, open agreement.
 * An initial refusal never invents a period. A closed period stays intact. */
export function consentChange(current: SharePointRecord | undefined, answer: ConsentAnswer) {
  const { type, state, date, terms } = answer;
  const email = answer.email.trim().toLowerCase();
  if (!isConsentEmail(email)) return 'Enter one valid email address for this consent.';
  if (!terms.trim()) return 'Choose the terms for this consent.';
  if (current?.Date && date < recordDay(current.Date)) return 'This answer predates the current consent. Check the individual Record.';
  const matches = current && current.Notes?.trim().toLowerCase() === email && current.Subtype === terms;
  if (matches && !current.End) {
    if (recordStateName(current) === 'Accept') {
      return { record: current, body: state === 'Accept' ? { date } : { state, date, end: date } };
    }
    if (state === 'Decline' && !current.Start && recordStateName(current) === 'Decline') {
      return { record: current, body: { date } };
    }
  }
  return { record: undefined, body: {
    type, state, date, notes: email, subtype: terms, start: state === 'Accept' ? date : '',
  } };
}

export function isConsentEmail(email: string): boolean {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email);
}
