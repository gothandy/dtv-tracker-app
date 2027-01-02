import { aggregateTagHours } from '../services/tag-hours';
import express, { Request, Response, Router } from 'express';
import { validateEditFields } from '../middleware/validate-edit-fields';
import { sharePointClient } from '../services/sharepoint-client';
import { runProfileStatsRefresh, computeAndSaveProfileStats } from '../services/profile-stats';
import { groupsRepository } from '../services/repositories/groups-repository';
import { sessionsRepository } from '../services/repositories/sessions-repository';
import { entriesRepository } from '../services/repositories/entries-repository';
import { profilesRepository } from '../services/repositories/profiles-repository';
import { regularsRepository } from '../services/repositories/regulars-repository';
import { recordsRepository } from '../services/repositories/records-repository';
import {
  validateArray,
  validateSession,
  validateEntry,
  validateGroup,
  validateProfile,
  convertProfile,
  calculateCurrentFY,
  calculateFinancialYear,
  calculateRollingYear,
  safeParseLookupId,
  parseHours,
  profileSlug,
  profileIdFromSlug,
  toMatchName,
  parseEmails,
  extractMetadataTags,
} from '../services/data-layer';
import { renderEmail } from '../services/email-renderer';
import { buildProfileTemplateVars } from '../services/email-vars';
import { templatesRepository } from '../services/repositories/templates-repository';
import { sendEmail } from '../services/graph-mail';
import { assertSafeRecipient, UnsafeRecipientError } from '../services/email-safe-list';
import { appKeyProblemMessage } from '../services/entra-auth-errors';
import {
  GROUP_LOOKUP,
  SESSION_LOOKUP,
  PROFILE_LOOKUP, PROFILE_DISPLAY,
  ENTRY_CANCELLED,
  ENTRY_LABELS,
  ENTRY_EVENTBRITE_ATTENDEE_ID,
  PROFILE_STATS,
  SESSION_METADATA
} from '../services/field-names';
import type { ProfileListResponse, ProfileResponse, ProfileDetailResponse, ProfileEntryResponse, ProfileGroupHours } from '../../types/api-responses';
import { trackerAccessForProfileUser } from '../services/tracker-access';
import type { ApiResponse, SharePointProfile } from '../../types/sharepoint';
import { sharePoint } from '../config';
import { requestOrigin } from '../services/request-origin';
import { ukToday } from '../../types/uk-date';
import { buildBadgeLookups, currentRecords, recordProfileId, recordStateName, recordsForProfile, recordType, toRecordResponse } from '../services/records';
import { consentEmails, validateConsentForm } from '../services/consent';
import { collectConsent } from '../services/collect-consent';
import { entryRecordFlags, recordFlags } from '../services/record-rules';
import { hoursInView, matchesHoursFilter, sessionsInView } from '../../types/hours';
import { matchesProfileRecordFilter, oneRecordPerType } from '../../types/profile-record-filter';

/** The cached lists whose items point at a Profile (Entries, Regulars, Records). */
const PROFILE_LINKED_CACHE_KEYS = ['entries', 'regulars', 'records'];

const router: Router = express.Router();

router.get('/profiles', async (req: Request, res: Response) => {
  try {
    const groupFilter = req.query.group ? String(req.query.group).toLowerCase() : undefined;

    const fy = calculateCurrentFY();
    const fyParam = req.query.fy ? String(req.query.fy) : null;
    const isRolling = fyParam === 'rolling';
    const isFuture = fyParam === 'future';
    const todayStr = ukToday();
    let thisFYStart: number;
    let lastFYStart: number;
    let rollingStart: string | undefined;
    let rollingEnd: string | undefined;
    if (isRolling) {
      ({ start: rollingStart, end: rollingEnd } = calculateRollingYear());
      thisFYStart = -1;
      lastFYStart = -2;
    } else {
      thisFYStart = (fyParam && fyParam.startsWith('FY')) ? parseInt(fyParam.replace('FY', '')) : fy.startYear;
      lastFYStart = thisFYStart - 1;
    }

    const [rawProfiles, rawEntries, rawSessions, rawGroups, rawRecords] = await Promise.all([
      profilesRepository.getAll(),
      entriesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const validProfiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const groups = validateArray(rawGroups, validateGroup, 'Group');
    const sessionMap = new Map(sessions.map(s => [s.ID, s]));

    let groupSessionIds: Set<number> | undefined;
    if (groupFilter) {
      const spGroup = groups.find(g => (g.Title || '').toLowerCase() === groupFilter);
      if (spGroup) {
        groupSessionIds = new Set(
          sessions.filter(s => safeParseLookupId(s[GROUP_LOOKUP]) === spGroup.ID).map(s => s.ID)
        );
      }
    }

    const profileStats = new Map<number, { hoursThisFY: number; hoursLastFY: number; hoursAll: number; sessionsThisFY: Set<number>; sessionsLastFY: Set<number>; sessionsAll: Set<number> }>();
    entries.forEach(e => {
      const volunteerId = safeParseLookupId(e[PROFILE_LOOKUP]);
      if (volunteerId === undefined) return;
      const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
      if (sessionId === undefined) return;
      if (groupSessionIds && !groupSessionIds.has(sessionId)) return;
      const session = sessionMap.get(sessionId);
      if (!session) return;
      const hours = parseHours(e.Hours);

      if (!profileStats.has(volunteerId)) {
        profileStats.set(volunteerId, { hoursThisFY: 0, hoursLastFY: 0, hoursAll: 0, sessionsThisFY: new Set(), sessionsLastFY: new Set(), sessionsAll: new Set() });
      }
      const ps = profileStats.get(volunteerId)!;
      ps.hoursAll += hours;
      ps.sessionsAll.add(sessionId);
      if (isFuture) {
        const sessionDate = session.Date.substring(0, 10);
        if (sessionDate >= todayStr && !e[ENTRY_CANCELLED]) {
          ps.hoursThisFY += hours;
          ps.sessionsThisFY.add(sessionId);
        }
      } else if (isRolling) {
        const sessionDate = session.Date.substring(0, 10);
        if (sessionDate >= rollingStart! && sessionDate <= rollingEnd!) {
          ps.hoursThisFY += hours;
          ps.sessionsThisFY.add(sessionId);
        }
      } else {
        const sessionFY = calculateFinancialYear(new Date(session.Date));
        if (sessionFY === thisFYStart) {
          ps.hoursThisFY += hours;
          ps.sessionsThisFY.add(sessionId);
        } else if (sessionFY === lastFYStart) {
          ps.hoursLastFY += hours;
          ps.sessionsLastFY.add(sessionId);
        }
      }
    });

    // Each Profile's current Record of each Type: the Record filters match on these (#322 §1)
    const profileRecordsMap = new Map<number, Array<{ type: string; state: string }>>();
    for (const r of currentRecords(rawRecords)) {
      const pid = recordProfileId(r);
      if (pid === undefined) continue;
      if (!profileRecordsMap.has(pid)) profileRecordsMap.set(pid, []);
      profileRecordsMap.get(pid)!.push({ type: recordType(r), state: recordStateName(r) });
    }
    for (const [pid, recs] of profileRecordsMap) profileRecordsMap.set(pid, oneRecordPerType(recs));

    const { memberIds, cardStatusMap } = buildBadgeLookups(rawRecords);

    const profileWarningsMap = new Map<number, Array<{ text: string; url?: string }>>();
    const financialYears = new Set<string>([calculateCurrentFY().key]);
    for (const sp of validProfiles) {
      if (!sp[PROFILE_STATS]) continue;
      try {
        const parsed = JSON.parse(sp[PROFILE_STATS]);
        if (parsed.warnings?.length) profileWarningsMap.set(sp.ID, parsed.warnings);
        for (const key of [...Object.keys(parsed.hoursByFY ?? {}), ...Object.keys(parsed.sessionsByFY ?? {})]) {
          if (/^FY\d{4}$/.test(key)) financialYears.add(key);
        }
      } catch { /* skip malformed */ }
    }

    const showTrackerAccess =
      req.session.user?.role === 'admin' || req.session.user?.role === 'checkin';

    const data: ProfileResponse[] = validProfiles.map(spProfile => {
      const profile = convertProfile(spProfile);
      const ps = profileStats.get(spProfile.ID);
      return {
        id: profile.id,
        slug: profileSlug(profile.name, profile.id),
        name: profile.name,
        email: profile.email,
        user: profile.user,
        ...(showTrackerAccess ? { trackerAccess: trackerAccessForProfileUser(spProfile.User) } : {}),
        isGroup: profile.isGroup,
        isMember: memberIds.has(spProfile.ID),
        cardStatus: cardStatusMap.get(spProfile.ID),
        hoursLastFY: ps ? Math.round(ps.hoursLastFY * 10) / 10 : 0,
        hoursThisFY: ps ? Math.round(ps.hoursThisFY * 10) / 10 : 0,
        hoursAll: ps ? Math.round(ps.hoursAll * 10) / 10 : 0,
        sessionsLastFY: ps ? ps.sessionsLastFY.size : 0,
        sessionsThisFY: ps ? ps.sessionsThisFY.size : 0,
        sessionsAll: ps ? ps.sessionsAll.size : 0,
        records: profileRecordsMap.get(spProfile.ID) || [],
        warnings: profileWarningsMap.get(spProfile.ID) || []
      };
    });

    const response: ProfileListResponse = { success: true, count: data.length, data, financialYears: [...financialYears].sort() };
    res.json(response);
  } catch (error: any) {
    console.error('Error fetching profiles:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch profiles from SharePoint',
      message: error.message
    });
  }
});

router.get('/profiles/export', async (req: Request, res: Response) => {
  try {
    const fyParam = String(req.query.fy || '');
    const groupFilter = req.query.group ? String(req.query.group).toLowerCase() : undefined;
    const searchFilter = req.query.search ? String(req.query.search).toLowerCase() : undefined;
    const typeFilter = req.query.type ? String(req.query.type) : undefined;
    const hoursFilter = req.query.hours ? String(req.query.hours) : undefined;
    const recordTypeFilter = req.query.recordType ? String(req.query.recordType) : undefined;
    const recordStateFilter = req.query.recordState ? String(req.query.recordState) : undefined;
    const profileIdsFilter = req.query.profileIds
      ? new Set(String(req.query.profileIds).split(',').map(Number).filter(n => !isNaN(n) && n > 0))
      : undefined;

    const [rawProfiles, rawEntries, rawSessions, rawGroups, rawRecords] = await Promise.all([
      profilesRepository.getAll(),
      entriesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const validProfiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const groups = validateArray(rawGroups, validateGroup, 'Group');
    const sessionMap = new Map(sessions.map(s => [s.ID, s]));

    // Group filter: restrict to sessions belonging to that group
    let groupSessionIds: Set<number> | undefined;
    if (groupFilter) {
      const spGroup = groups.find(g => (g.Title || '').toLowerCase() === groupFilter);
      if (spGroup) {
        groupSessionIds = new Set(
          sessions.filter(s => safeParseLookupId(s[GROUP_LOOKUP]) === spGroup.ID).map(s => s.ID)
        );
      }
    }

    const fy = calculateCurrentFY();
    const thisFYStart = (fyParam && fyParam.startsWith('FY')) ? parseInt(fyParam.replace('FY', '')) : fy.startYear;
    const lastFYStart = thisFYStart - 1;

    // Calculate hours and session counts per profile
    const profileStats = new Map<number, { hoursThisFY: number; hoursLastFY: number; hoursAll: number; sessionsThisFY: Set<number>; sessionsLastFY: Set<number>; sessionsAll: Set<number> }>();
    entries.forEach(e => {
      const volunteerId = safeParseLookupId(e[PROFILE_LOOKUP]);
      if (volunteerId === undefined) return;
      const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
      if (sessionId === undefined) return;
      if (groupSessionIds && !groupSessionIds.has(sessionId)) return;
      const session = sessionMap.get(sessionId);
      if (!session) return;
      const hours = parseHours(e.Hours);
      const sessionFY = calculateFinancialYear(new Date(session.Date));
      if (!profileStats.has(volunteerId)) {
        profileStats.set(volunteerId, { hoursThisFY: 0, hoursLastFY: 0, hoursAll: 0, sessionsThisFY: new Set(), sessionsLastFY: new Set(), sessionsAll: new Set() });
      }
      const ps = profileStats.get(volunteerId)!;
      ps.hoursAll += hours;
      ps.sessionsAll.add(sessionId);
      if (sessionFY === thisFYStart) { ps.hoursThisFY += hours; ps.sessionsThisFY.add(sessionId); }
      else if (sessionFY === lastFYStart) { ps.hoursLastFY += hours; ps.sessionsLastFY.add(sessionId); }
    });

    // Build records map
    // Each Profile's current Record of each Type: the Record filters match on these (#322 §1)
    const profileRecordsMap = new Map<number, Array<{ type: string; state: string }>>();
    for (const r of currentRecords(rawRecords)) {
      const pid = recordProfileId(r);
      if (pid === undefined) continue;
      if (!profileRecordsMap.has(pid)) profileRecordsMap.set(pid, []);
      profileRecordsMap.get(pid)!.push({ type: recordType(r), state: recordStateName(r) });
    }
    for (const [pid, recs] of profileRecordsMap) profileRecordsMap.set(pid, oneRecordPerType(recs));

    // Build profile list with stats
    let profileList = validProfiles.map(spProfile => {
      const profile = convertProfile(spProfile);
      const ps = profileStats.get(spProfile.ID);
      return {
        id: spProfile.ID,
        name: profile.name || '',
        email: profile.email || '',
        isGroup: profile.isGroup,
        hoursThisFY: ps ? Math.round(ps.hoursThisFY * 10) / 10 : 0,
        hoursLastFY: ps ? Math.round(ps.hoursLastFY * 10) / 10 : 0,
        hoursAll: ps ? Math.round(ps.hoursAll * 10) / 10 : 0,
        sessionsThisFY: ps ? ps.sessionsThisFY.size : 0,
        sessionsLastFY: ps ? ps.sessionsLastFY.size : 0,
        sessionsAll: ps ? ps.sessionsAll.size : 0,
        records: profileRecordsMap.get(spProfile.ID) || []
      };
    });

    // Apply filters
    if (searchFilter) {
      profileList = profileList.filter(p =>
        p.name.toLowerCase().includes(searchFilter) ||
        p.email.toLowerCase().includes(searchFilter)
      );
    }
    if (typeFilter === 'individuals') profileList = profileList.filter(p => !p.isGroup);
    else if (typeFilter === 'groups') profileList = profileList.filter(p => p.isGroup);

    // Hours filter uses FY-appropriate hours
    if (hoursFilter) profileList = profileList.filter(p => matchesHoursFilter(hoursInView(p, fyParam), hoursFilter));

    // Record filters: the same rule as the Profiles page (State works with or without a Type)
    if (recordTypeFilter || recordStateFilter) {
      profileList = profileList.filter(p => matchesProfileRecordFilter(p.records, recordTypeFilter ?? '', recordStateFilter ?? ''));
    }

    // Filter out profiles with no activity unless showing all or explicitly requesting 0h
    if (fyParam !== 'all' && hoursFilter !== '0') {
      profileList = profileList.filter(p => p.hoursThisFY > 0 || p.sessionsThisFY > 0);
    }

    // Explicit ID selection (from checkbox selection on the volunteers page)
    if (profileIdsFilter && profileIdsFilter.size > 0) {
      profileList = profileList.filter(p => profileIdsFilter.has(p.id));
    }

    // Sort by name
    profileList.sort((a, b) => a.name.localeCompare(b.name));


    const csvHeader = '"Name","Email","Sessions","Hours"';
    const csvRows = profileList.map(p => {
      const name = p.name.replace(/"/g, '""');
      const email = p.email.replace(/"/g, '""');
      return `"${name}","${email}",${sessionsInView(p, fyParam)},${hoursInView(p, fyParam)}`;
    });

    const csv = [csvHeader, ...csvRows].join('\n');
    const todayStr = ukToday();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${todayStr} Profiles.csv"`);
    res.send('\uFEFF' + csv);
  } catch (error: any) {
    console.error('Error exporting profiles CSV:', error);
    res.status(500).json({ success: false, error: 'Failed to export profiles', message: error.message });
  }
});

router.post('/profiles/bulk-email', async (req: Request, res: Response) => {
  try {
    const { profileIds, templateId, preview } = req.body as {
      profileIds?: unknown;
      templateId?: unknown;
      preview?: boolean;
    };

    if (!Array.isArray(profileIds) || profileIds.length === 0) {
      res.status(400).json({ success: false, error: 'profileIds array is required' });
      return;
    }
    const templateNumber = Number(templateId);
    const template = Number.isInteger(templateNumber)
      ? await templatesRepository.getForContext(templateNumber, 'Profile')
      : undefined;
    if (!template) {
      res.status(400).json({ success: false, error: 'Choose a profile email template' });
      return;
    }

    const allProfiles = await profilesRepository.getAll();
    const allRecords = await recordsRepository.getAll();
    const base = requestOrigin(req);


    const targets: Array<{ profile: SharePointProfile; email: string }> = [];
    let skipped = 0;

    for (const profileId of profileIds) {
      const id = parseInt(String(profileId), 10);
      if (isNaN(id)) {
        skipped++;
        continue;
      }
      const spProfile = allProfiles.find(p => p.ID === id);
      if (!spProfile || spProfile.IsGroup) {
        skipped++;
        continue;
      }
      const primaryEmail = parseEmails(spProfile.Email)[0];
      if (!primaryEmail) {
        skipped++;
        continue;
      }
      targets.push({ profile: spProfile, email: primaryEmail });
    }

    if (!targets.length) {
      res.status(400).json({ success: false, error: 'No selected profiles have an email address' });
      return;
    }

    const renderAndSend = async (profile: SharePointProfile, toEmail: string) => {
      const vars = buildProfileTemplateVars(profile, base, recordsForProfile(allRecords, profile.ID));
      const rendered = await renderEmail(template, vars);
      await sendEmail({ to: toEmail, subject: rendered.subject, html: rendered.html, text: rendered.text });
    };

    if (preview === true) {
      const adminEmail = req.session.user?.email;
      if (!adminEmail) {
        res.status(400).json({ success: false, error: 'No email address on your account for preview' });
        return;
      }
      await renderAndSend(targets[0].profile, adminEmail);
      res.json({ success: true, data: { sent: 1, skipped } } as ApiResponse<{ sent: number; skipped: number }>);
      return;
    }

    // Check every recipient first, so a slot refuses the whole send rather than part of it.
    for (const { email } of targets) await assertSafeRecipient(email);

    let sent = 0;
    for (const { profile, email } of targets) {
      await renderAndSend(profile, email);
      sent++;
    }

    res.json({ success: true, data: { sent, skipped } } as ApiResponse<{ sent: number; skipped: number }>);
  } catch (error: any) {
    console.error('Error sending bulk profile email:', error);
    if (error instanceof UnsafeRecipientError) {
      res.status(403).json({ success: false, error: error.message });
      return;
    }
    // The app's own key switched off (e.g. a slot overnight) or its secret expired: say so.
    const keyProblem = appKeyProblemMessage(error);
    if (keyProblem) {
      res.status(503).json({ success: false, error: keyProblem });
      return;
    }
    res.status(500).json({ success: false, error: 'Failed to send email', message: error.message });
  }
});

router.post('/profiles/:id/consent', validateEditFields('privacyConsent', 'photoConsent', 'terms', 'email', 'submissionId'), async (req: Request, res: Response) => {
  try {
    const profileId = Number(req.params.id);
    if (!Number.isSafeInteger(profileId) || profileId < 1) {
      res.status(400).json({ success: false, error: 'Invalid profile ID' });
      return;
    }
    // Self-service users may only submit consent for their own profile
    if (req.session.user?.role === 'selfservice') {
      const ownIds = req.session.user.profileIds?.length
        ? req.session.user.profileIds
        : (req.session.user.profileId ? [req.session.user.profileId] : []);
      if (!ownIds.includes(profileId)) {
        res.status(403).json({ success: false, error: 'Not permitted' });
        return;
      }
    }

    const { submissionId } = req.body;
    if (typeof submissionId !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(submissionId)) {
      res.status(400).json({ success: false, error: 'Reload the consent form before saving.' });
      return;
    }
    const profile = await profilesRepository.getById(profileId);
    if (!profile) {
      res.status(404).json({ success: false, error: 'Profile not found.' });
      return;
    }
    const answer = validateConsentForm(req.body, consentEmails(req.session.user, profile.Email));
    const problem = typeof answer === 'string' ? answer : await collectConsent(profileId, submissionId, answer);
    if (problem) {
      res.status(400).json({ success: false, error: problem });
      return;
    }

    computeAndSaveProfileStats(profileId).catch(err =>
      console.error(`[Stats] Failed targeted profile update for profile ${profileId}:`, err)
    );
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error saving consent:', error);
    res.status(500).json({ success: false, error: 'Failed to save consent', message: error.message });
  }
});

router.post('/profiles', async (req: Request, res: Response) => {
  try {
    const { name, email } = req.body;

    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ success: false, error: 'Name is required' });
      return;
    }

    const nameNorm = name.trim().toLowerCase();
    const allProfiles = await profilesRepository.getAll();
    const nameClash = allProfiles.find(p => (p.Title || '').toLowerCase() === nameNorm);
    if (nameClash) {
      res.status(409).json({ success: false, error: `A profile named "${name.trim()}" already exists` });
      return;
    }

    const fields: { Title: string; Email?: string; MatchName?: string } = {
      Title: name.trim(),
      MatchName: toMatchName(name.trim())
    };
    if (typeof email === 'string' && email.trim()) {
      fields.Email = email.trim();
    }

    const id = await profilesRepository.create(fields);
    res.json({ success: true, data: { id, slug: profileSlug(fields.Title, id), name: fields.Title, email: fields.Email || '' } });
  } catch (error: any) {
    console.error('Error creating profile:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create profile',
      message: error.message
    });
  }
});

router.get('/profiles/:slug', async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug).toLowerCase();

    // Phase 1: resolve profile + cached lookups
    const [rawProfiles, rawSessions, rawGroups, rawRegulars, rawRecords] = await Promise.all([
      profilesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      regularsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profileId = profileIdFromSlug(slug);
    if (profileId === undefined) {
      res.status(404).json({ success: false, error: 'Invalid profile slug' });
      return;
    }
    const spProfile = profiles.find(p => p.ID === profileId);
    if (!spProfile) {
      res.status(404).json({ success: false, error: 'Profile not found' });
      return;
    }

    // Self-service users may only view their own profile(s).
    if (req.session.user?.role === 'selfservice') {
      const allowedIds = req.session.user.profileIds || [];
      if (!allowedIds.includes(spProfile.ID)) {
        res.status(403).json({ success: false, error: 'Not permitted' });
        return;
      }
    }

    const profile = convertProfile(spProfile);

    // Phase 2: fetch only this profile's entries (live, targeted Graph query)
    const rawEntries = await entriesRepository.getByProfileId(spProfile.ID);
    const profileEntries = validateArray(rawEntries, validateEntry, 'Entry');

    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const sessionMap = new Map(sessions.map(s => [s.ID, s]));

    const groups = validateArray(rawGroups, validateGroup, 'Group');
    const groupMap = new Map(groups.map(g => [g.ID, g]));
    const groupKeyMap = new Map(groups.map(g => [g.ID, (g.Title || '').toLowerCase()]));

    // Build regulars lookup for this volunteer: crewId → regularId
    const regularsByCrewId = new Map<number, number>();
    rawRegulars.forEach(r => {
      if (safeParseLookupId(r[PROFILE_LOOKUP]) === spProfile.ID) {
        const crewId = safeParseLookupId(r[GROUP_LOOKUP]);
        if (crewId !== undefined) regularsByCrewId.set(crewId, r.ID);
      }
    });

    // Calculate FY hours from entries and build group hours breakdown
    const fy = calculateCurrentFY();
    const lastFYStart = fy.startYear - 1;
    let calculatedThisFY = 0;
    let calculatedLastFY = 0;
    let calculatedAll = 0;

    const { start: rollingCutoffStr, end: todayStr } = calculateRollingYear();

    const groupHoursMap = new Map<number, { groupName: string; hoursThisFY: number; hoursLastFY: number; hoursAll: number; hoursRolling: number }>();

    profileEntries.forEach(e => {
      const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
      if (sessionId === undefined) return;
      const session = sessionMap.get(sessionId);
      if (!session) return;
      const hours = parseHours(e.Hours);
      const sessionFY = calculateFinancialYear(new Date(session.Date));
      const sessionDate = session.Date.substring(0, 10);

      calculatedAll += hours;
      if (sessionFY === fy.startYear) {
        calculatedThisFY += hours;
      } else if (sessionFY === lastFYStart) {
        calculatedLastFY += hours;
      }

      const groupId = safeParseLookupId(session[GROUP_LOOKUP]);
      if (groupId !== undefined) {
        const isRolling = sessionDate >= rollingCutoffStr && sessionDate <= todayStr;
        const existing = groupHoursMap.get(groupId);
        if (existing) {
          existing.hoursAll += hours;
          if (sessionFY === fy.startYear) existing.hoursThisFY += hours;
          else if (sessionFY === lastFYStart) existing.hoursLastFY += hours;
          if (isRolling) existing.hoursRolling += hours;
        } else {
          const group = groupMap.get(groupId);
          groupHoursMap.set(groupId, {
            groupName: group?.Name || group?.Title || 'Unknown',
            hoursThisFY: sessionFY === fy.startYear ? hours : 0,
            hoursLastFY: sessionFY === lastFYStart ? hours : 0,
            hoursAll: hours,
            hoursRolling: isRolling ? hours : 0,
          });
        }
      }
    });

    // Groups where the volunteer is a regular but has no hours in any period are excluded
    // per #147 — the edge case of regulars with no attendance is ignored for now.

    const MIN_REGULAR_HOURS = 6;
    const groupHours: ProfileGroupHours[] = [...groupHoursMap.entries()]
      .filter(([, { hoursRolling }]) => hoursRolling >= MIN_REGULAR_HOURS)
      .map(([groupId, { groupName, hoursThisFY, hoursLastFY, hoursAll, hoursRolling }]) => {
        const regularId = regularsByCrewId.get(groupId);
        return {
          groupId,
          groupKey: groupKeyMap.get(groupId) || '',
          groupName,
          hoursThisFY: Math.round(hoursThisFY * 10) / 10,
          hoursLastFY: Math.round(hoursLastFY * 10) / 10,
          hoursAll: Math.round(hoursAll * 10) / 10,
          hoursRolling: Math.round(hoursRolling * 10) / 10,
          isRegular: regularId !== undefined,
          regularId
        };
      })
      .sort((a, b) => b.hoursRolling - a.hoursRolling);

    // Parse profile stats first so isNew can be derived per entry
    let profileWarnings: Array<{ text: string; url?: string }> = [];
    let firstSessionId: number | undefined;
    const storedStats = spProfile[PROFILE_STATS];
    if (storedStats) {
      try {
        const parsed = JSON.parse(storedStats);
        if (parsed.warnings?.length) profileWarnings = parsed.warnings;
        firstSessionId = Array.isArray(parsed.sessionIds) ? parsed.sessionIds[0] : undefined;
      } catch { /* skip malformed */ }
    }

    const profileRecords = recordsForProfile(rawRecords, spProfile.ID);
    // Build entry responses sorted by date desc
    const entryResponses: ProfileEntryResponse[] = profileEntries
      .map(e => {
        const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
        const session = sessionId !== undefined ? sessionMap.get(sessionId) : undefined;
        const groupId = session ? safeParseLookupId(session[GROUP_LOOKUP]) : undefined;
        const group = groupId !== undefined ? groupMap.get(groupId) : undefined;
        const date = session?.Date || '';
        const sessionFY = date ? calculateFinancialYear(new Date(date)) : 0;
        return {
          id: e.ID,
          ...entryRecordFlags(profileRecords, date),
          date,
          groupKey: groupId !== undefined ? groupKeyMap.get(groupId) : undefined,
          groupName: group?.Name || group?.Title,
          sessionName: session?.Name || undefined,
          count: e.Count || 1,
          hours: parseHours(e.Hours),
          checkedIn: e.Checked || false,
          notes: e.Notes,
          accompanyingAdultId: safeParseLookupId(e.AccompanyingAdultLookupId),
          financialYear: `FY${sessionFY}`,
          cancelled: e[ENTRY_CANCELLED] || undefined,
          labels: e[ENTRY_LABELS],
          isNew: firstSessionId !== undefined && sessionId === firstSessionId ? true : undefined,
          eventbriteAttendeeId: e[ENTRY_EVENTBRITE_ATTENDEE_ID] || undefined,
        };
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    const currentEmails = parseEmails(spProfile.Email);

    const today = ukToday();
    const badges = buildBadgeLookups(profileRecords);
    const records = profileRecords.map(r => toRecordResponse(r, today));

    // Wrap opts in to a calendar-year trail summary using the entries already loaded above.
    const wrapYear = req.query.wrapYear;
    let wrapTrailHours: ProfileDetailResponse['wrapTrailHours'];
    if (typeof wrapYear === 'string' && /^\d{4}$/.test(wrapYear)) {
      const hoursBySession = new Map<number, number>();
      for (const entry of profileEntries) {
        if (entry[ENTRY_CANCELLED]) continue;
        const hours = parseHours(entry.Hours);
        if (!entry.Checked && hours <= 0) continue;
        const sessionId = safeParseLookupId(entry[SESSION_LOOKUP]);
        if (sessionId === undefined) continue;
        const day = sessionMap.get(sessionId)?.Date?.slice(0, 10);
        if (!day || !day.startsWith(`${wrapYear}-`) || day > today) continue;
        hoursBySession.set(sessionId, (hoursBySession.get(sessionId) ?? 0) + hours);
      }
      const rawTagHours = new Map<string, number>();
      for (const [sessionId, hours] of hoursBySession) {
        const labels = new Set(extractMetadataTags(sessionMap.get(sessionId)?.[SESSION_METADATA])
          .map(tag => tag.label.trim()).filter(Boolean));
        for (const label of labels) {
          rawTagHours.set(label, (rawTagHours.get(label) ?? 0) + hours);
        }
      }
      wrapTrailHours = Array.from(aggregateTagHours(rawTagHours), ([label, hours]) => ({
        label, hours: Math.round(hours * 10) / 10, depth: label.split(':').length - 1
      }));
    }

    const isSelfService = req.session.user?.role === 'selfservice';
    const trustedMicrosoft = req.session.user?.role === 'admin' || req.session.user?.role === 'checkin';

    const data: ProfileDetailResponse = {
      id: profile.id,
      slug: profileSlug(profile.name, profile.id),
      name: profile.name,
      emails: profile.emails,
      consentEmails: consentEmails(req.session.user, spProfile.Email),
      matchName: spProfile.MatchName,
      user: spProfile.User,
      ...(trustedMicrosoft ? { trackerAccess: trackerAccessForProfileUser(spProfile.User) } : {}),
      isGroup: profile.isGroup,
      // Worked out from Records, as the Profiles list does, not read from the stored Stats
      isMember: badges.memberIds.has(spProfile.ID),
      cardStatus: badges.cardStatusMap.get(spProfile.ID),
      isDofE: recordFlags(profileRecords, today).isDofE || undefined,
      hoursLastFY: Math.round(calculatedLastFY * 10) / 10,
      hoursThisFY: Math.round(calculatedThisFY * 10) / 10,
      hoursAll: Math.round(calculatedAll * 10) / 10,
      groupHours,
      regularCount: regularsByCrewId.size,
      entries: entryResponses,
      ...(wrapTrailHours && { wrapTrailHours }),
      records: records.length > 0 ? records : undefined,
      // linkedProfiles and warnings expose other volunteers' data — hidden from self-service
      linkedProfiles: isSelfService ? undefined : (currentEmails.length > 0
        ? (rawProfiles as any[])
            .filter((p: any) => p.ID !== spProfile.ID && parseEmails(p.Email).some((e: string) => currentEmails.includes(e)))
            .map((p: any) => ({ id: p.ID, slug: profileSlug(p.Title, p.ID), name: p.Title || '' }))
        : undefined),
      warnings: (!isSelfService && profileWarnings.length) ? profileWarnings : undefined
    };

    res.json({ success: true, data } as ApiResponse<ProfileDetailResponse>);
  } catch (error: any) {
    console.error('Error fetching profile detail:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch profile detail',
      message: error.message
    });
  }
});

router.patch('/profiles/:slug', validateEditFields('name', 'emails', 'matchName', 'user', 'isGroup'), async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug).toLowerCase();
    const { name, emails, matchName, user, isGroup } = req.body;

    const fields: Record<string, any> = {};
    if (typeof name === 'string' && name.trim()) {
      fields.Title = name.trim();
      // Auto-derive MatchName from new name unless caller supplied one explicitly
      if (typeof matchName !== 'string') fields.MatchName = toMatchName(name.trim());
    }
    if (Array.isArray(emails)) fields.Email = emails.map((e: string) => e.trim()).filter(Boolean).join(',');
    if (typeof matchName === 'string') fields.MatchName = matchName;
    if (typeof user === 'string') fields.User = user.trim();
    if (typeof isGroup === 'boolean') fields.IsGroup = isGroup;

    if (Object.keys(fields).length === 0) {
      res.status(400).json({ success: false, error: 'No valid fields to update' });
      return;
    }

    const rawProfiles = await profilesRepository.getAll();
    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profileId = profileIdFromSlug(slug);
    if (profileId === undefined) {
      res.status(404).json({ success: false, error: 'Invalid profile slug' });
      return;
    }
    const spProfile = profiles.find(p => p.ID === profileId);
    if (!spProfile) {
      res.status(404).json({ success: false, error: 'Profile not found' });
      return;
    }

    await profilesRepository.updateFields(spProfile.ID, fields);
    await computeAndSaveProfileStats(spProfile.ID);
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error updating profile:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update profile',
      message: error.message
    });
  }
});

router.post('/profiles/:slug/transfer', async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug).toLowerCase();
    const { targetProfileId, deleteAfter, addEmail } = req.body;

    if (!targetProfileId || typeof targetProfileId !== 'number') {
      res.status(400).json({ success: false, error: 'targetProfileId is required and must be a number' });
      return;
    }

    // Read what points at the Profile fresh from SharePoint, not the cache: anything added
    // outside the app since the cache filled would otherwise be missed, and left pointing
    // at a deleted Profile.
    sharePointClient.clearCacheKey(PROFILE_LINKED_CACHE_KEYS);
    const [rawProfiles, rawEntries, rawRegulars, rawRecords] = await Promise.all([
      profilesRepository.getAll(),
      entriesRepository.getAll(),
      regularsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profileId = profileIdFromSlug(slug);
    if (profileId === undefined) {
      res.status(404).json({ success: false, error: 'Invalid profile slug' });
      return;
    }
    const sourceProfile = profiles.find(p => p.ID === profileId);
    if (!sourceProfile) {
      res.status(404).json({ success: false, error: 'Source profile not found' });
      return;
    }

    const targetProfile = profiles.find(p => p.ID === targetProfileId);
    if (!targetProfile) {
      res.status(404).json({ success: false, error: 'Target profile not found' });
      return;
    }

    if (sourceProfile.ID === targetProfile.ID) {
      res.status(400).json({ success: false, error: 'Source and target profiles must be different' });
      return;
    }

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const sourceEntries = entries.filter(e => safeParseLookupId(e[PROFILE_LOOKUP]) === sourceProfile.ID);
    const entriesListGuid = sharePoint.lists.entries;

    // Transfer entries
    let entriesTransferred = 0;
    for (const entry of sourceEntries) {
      await sharePointClient.updateListItem(entriesListGuid, entry.ID, {
        [PROFILE_LOOKUP]: String(targetProfile.ID)
      });
      entriesTransferred++;
    }

    // Transfer regulars (skip if target already has the same group)
    const sourceRegulars = rawRegulars.filter(r => safeParseLookupId(r[PROFILE_LOOKUP]) === sourceProfile.ID);
    const targetRegularGroups = new Set(
      rawRegulars
        .filter(r => safeParseLookupId(r[PROFILE_LOOKUP]) === targetProfile.ID)
        .map(r => safeParseLookupId(r[GROUP_LOOKUP]))
        .filter((id): id is number => id !== undefined)
    );
    const regularsListGuid = sharePoint.lists.regulars;

    let regularsTransferred = 0;
    for (const regular of sourceRegulars) {
      const groupId = safeParseLookupId(regular[GROUP_LOOKUP]);
      if (groupId !== undefined && !targetRegularGroups.has(groupId)) {
        await sharePointClient.updateListItem(regularsListGuid, regular.ID, {
          [PROFILE_LOOKUP]: String(targetProfile.ID)
        });
        regularsTransferred++;
      } else {
        await regularsRepository.delete(regular.ID);
      }
    }

    // Transfer every Record: a Profile can hold several of a Type, and the latest by Date is current (#322 §1)
    let recordsTransferred = 0;
    const sourceRecords = recordsForProfile(rawRecords, sourceProfile.ID);
    const recordsListGuid = sharePoint.lists.records;

    for (const record of sourceRecords) {
      await sharePointClient.updateListItem(recordsListGuid, record.ID, {
        ProfileLookupId: String(targetProfile.ID)
      });
      recordsTransferred++;
    }

    // Add source primary email to target if requested — non-fatal: transfer already committed above
    let emailAdded: string | null = null;
    let emailAddError: string | null = null;
    if (addEmail) {
      try {
        const sourceEmails = (sourceProfile.Email ?? '').split(',').map((e: string) => e.trim()).filter(Boolean);
        const sourceEmail = sourceEmails[0];
        if (sourceEmail) {
          const targetEmails = (targetProfile.Email ?? '').split(',').map((e: string) => e.trim()).filter(Boolean);
          if (!targetEmails.includes(sourceEmail)) {
            await profilesRepository.updateFields(targetProfile.ID, {
              Email: [...targetEmails, sourceEmail].join(',')
            });
            emailAdded = sourceEmail;
          }
        }
      } catch (err: any) {
        console.error('[Transfer] addEmail step failed (transfer already committed):', err);
        emailAddError = 'Email could not be added — please add it manually on the target profile';
      }
    }

    sharePointClient.clearCache();

    // A new booking or consent may have arrived while the transfer was running.
    let deleted = false;
    let deleteWarning: string | undefined;
    if (deleteAfter === true) {
      const [entriesNow, regularsNow, recordsNow] = await Promise.all([
        entriesRepository.getAll(), regularsRepository.getAll(), recordsRepository.getAll(),
      ]);
      if (entriesNow.some(e => safeParseLookupId(e[PROFILE_LOOKUP]) === sourceProfile.ID) ||
          regularsNow.some(r => safeParseLookupId(r[PROFILE_LOOKUP]) === sourceProfile.ID) ||
          recordsForProfile(recordsNow, sourceProfile.ID).length) {
        deleteWarning = 'Source profile retained because linked items remain. Review it before retrying Transfer.';
      } else {
        await profilesRepository.delete(sourceProfile.ID);
        deleted = true;
      }
    }

    // Update stats for target (all entries now belong to it); also source if kept
    computeAndSaveProfileStats(targetProfile.ID).catch(err =>
      console.error(`[Stats] Failed targeted profile update for target profile ${targetProfile.ID}:`, err)
    );
    if (!deleted) {
      computeAndSaveProfileStats(sourceProfile.ID).catch(err =>
        console.error(`[Stats] Failed targeted profile update for source profile ${sourceProfile.ID}:`, err)
      );
    }

    const targetSlug = profileSlug(targetProfile.Title, targetProfile.ID);
    console.log(`[Transfer] ${sourceProfile.Title} → ${targetProfile.Title}: ${entriesTransferred} entries, ${regularsTransferred} regulars, ${recordsTransferred} records${emailAdded ? `, email ${emailAdded} added` : ''}${deleted ? ', deleted source' : ''}`);

    res.json({
      success: true,
      data: { entriesTransferred, regularsTransferred, recordsTransferred, emailAdded, emailAddError, deleted, deleteWarning, targetSlug }
    });
  } catch (error: any) {
    console.error('Error transferring profile:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to transfer profile',
      message: error.message
    });
  }
});

router.delete('/profiles/:slug', async (req: Request, res: Response) => {
  try {
    const slug = String(req.params.slug).toLowerCase();

    // Read what points at the Profile fresh from SharePoint, not the cache: anything added
    // outside the app since the cache filled would otherwise be missed, and left pointing
    // at a deleted Profile.
    sharePointClient.clearCacheKey(PROFILE_LINKED_CACHE_KEYS);
    const [rawProfiles, rawEntries, rawRegulars, rawRecords] = await Promise.all([
      profilesRepository.getAll(),
      entriesRepository.getAll(),
      regularsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profileId = profileIdFromSlug(slug);
    if (profileId === undefined) {
      res.status(404).json({ success: false, error: 'Invalid profile slug' });
      return;
    }
    const spProfile = profiles.find(p => p.ID === profileId);
    if (!spProfile) {
      res.status(404).json({ success: false, error: 'Profile not found' });
      return;
    }

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const profileEntries = entries.filter(e => safeParseLookupId(e[PROFILE_LOOKUP]) === spProfile.ID);
    if (profileEntries.length > 0) {
      res.status(400).json({ success: false, error: 'Cannot delete profile with existing entries' });
      return;
    }

    const profileRegulars = rawRegulars.filter(r => safeParseLookupId(r[PROFILE_LOOKUP]) === spProfile.ID);
    if (profileRegulars.length > 0) {
      res.status(400).json({ success: false, error: 'Cannot delete profile with existing regulars' });
      return;
    }

    const profileRecords = recordsForProfile(rawRecords, spProfile.ID);
    if (profileRecords.length > 0) {
      res.status(400).json({ success: false, error: 'Cannot delete profile with existing records' });
      return;
    }

    await profilesRepository.delete(spProfile.ID);
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error deleting profile:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete profile',
      message: error.message
    });
  }
});

router.post('/profiles/refresh-stats', async (req: Request, res: Response) => {
  try {
    const result = await runProfileStatsRefresh();
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error('[Stats] Profile refresh failed:', error);
    res.status(500).json({ success: false, error: 'Stats refresh failed', message: error.message });
  }
});

export = router;
