/** Coordinate the two Tracker form answers independently of the audit list. */
import NodeCache from 'node-cache';
import { ukDate } from '../../types/uk-date';
import { prepareConsentSave, saveRecord } from './record-writer';
import { recordsRepository } from './repositories/records-repository';
import { statesRepository } from './repositories/states-repository';

interface Submission {
  instant: string;
  email: string;
  terms: string;
  photo: boolean;
  privacySaved: boolean;
  photoSaved: boolean;
  running?: Promise<string | undefined>;
}

// A network retry in the same app instance reuses the original submission.
// A fresh form always gets a new reference, even for the same answers and day.
const recent = new NodeCache({ stdTTL: 3600, useClones: false });

export async function collectConsent(
  profileId: number, submissionId: string, answer: Pick<Submission, 'email' | 'terms' | 'photo'>,
): Promise<string | undefined> {
  const key = profileId + ':' + submissionId;
  let form = recent.get<Submission>(key);
  if (!form) {
    form = { ...answer, instant: new Date().toISOString(), privacySaved: false, photoSaved: false };
    recent.set(key, form);
  } else if (form.email !== answer.email || form.terms !== answer.terms || form.photo !== answer.photo) {
    return 'This submission has different answers. Reload the form and check the saved consent.';
  }
  if (form.photoSaved) return;
  if (form.running) return form.running;
  form.running = saveAnswers(profileId, form);
  try {
    const problem = await form.running;
    if (problem && !form.privacySaved) recent.del(key);
    return problem;
  } finally {
    form.running = undefined;
  }
}

async function saveAnswers(profileId: number, form: Submission): Promise<string | undefined> {
  const [records, states] = await Promise.all([
    recordsRepository.getByProfile(profileId), statesRepository.getStates(),
  ]);
  const details = { date: ukDate(new Date(form.instant)), notes: form.email, subtype: form.terms };
  // Validate both before the first write. If the second write failed, resume there.
  const privacy = !form.privacySaved && prepareConsentSave(profileId,
    { ...details, type: 'Privacy Consent', state: 'Accept' }, records, states, form.instant);
  const photo = prepareConsentSave(profileId,
    { ...details, type: 'Photo Consent', state: form.photo ? 'Accept' : 'Decline' }, records, states, form.instant);
  if (typeof privacy === 'string') return privacy;
  if (typeof photo === 'string') return photo;
  if (privacy) {
    await saveRecord(privacy);
    form.privacySaved = true;
  }
  await saveRecord(photo);
  form.photoSaved = true;
}
