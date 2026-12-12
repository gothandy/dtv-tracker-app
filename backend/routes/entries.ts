import express, { Request, Response, Router } from 'express';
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
  validateProfile,
  convertGroup,
  calculateCurrentFY,
  calculateFinancialYear,
  findGroupByKey,
  findSessionByGroupAndDate,
  safeParseLookupId,
  parseHours,
  profileSlug,
  parseEmails,
  calculateSessionStats,
  sessionScheduleFields,
  formatSessionTimeRangeProse
} from '../services/data-layer';
import { syncAttendeesForSession } from '../services/eventbrite-sync';
import {
  GROUP_LOOKUP, GROUP_DISPLAY,
  SESSION_LOOKUP,
  SESSION_STATS,
  PROFILE_LOOKUP, PROFILE_DISPLAY, PROFILE_STATS,
  ENTRY_CANCELLED,
  ENTRY_LABELS,
  ENTRY_EVENTBRITE_ATTENDEE_ID,
  ACCOMPANYING_ADULT_LOOKUP
} from '../services/field-names';
import { getAttendees, getCancelledAttendees, getEventConfigCheck, getEventSchedule } from '../services/eventbrite-client';
import { sendEmail } from '../services/graph-mail';
import { assertSafeRecipient, UnsafeRecipientError } from '../services/email-safe-list';
import { appKeyProblemMessage } from '../services/entra-auth-errors';
import { renderEmail } from '../services/email-renderer';
import { buildSessionTemplateVars } from '../services/email-vars';
import { templatesRepository } from '../services/repositories/templates-repository';

import { computeAndSaveProfileStats } from '../services/profile-stats';
import { cancelledChange } from '../services/entry-cancel';
import { can } from '../../types/permissions';
import { refreshSessionMediaStats } from '../services/session-stats';
import multer from 'multer';
import { sharePointClient } from '../services/sharepoint-client';
import { mediaDriveId, exifDate, mediaFilename } from '../services/media-upload';

import type { MediaStatus, EntryDetailResponse, EntryListItemResponse, RecentSignupResponse, EntryUploadContextResponse } from '../../types/api-responses';
import { trackerAccessForProfileUser } from '../services/tracker-access';
import type { ApiResponse } from '../../types/sharepoint';
import { requestOrigin } from '../services/request-origin';
import { ukToday, ukYearAgo } from '../../types/uk-date';
import { recordFlags } from '../services/record-rules';

const router: Router = express.Router();

// Recomputes and saves the Stats field for a single session after an entry change.
// Called as fire-and-forget after entry writes so the response isn't delayed.
// preservedMedia is extracted from cached session Stats before the write clears the cache.
async function computeAndSaveSessionStats(
  sessionId: number,
  preservedMedia: { media?: number; mediaStatus?: MediaStatus } = {},
): Promise<void> {
  const start = Date.now();
  const [sessionEntries, profilesRaw] = await Promise.all([
    entriesRepository.getBySessionIds([sessionId]),
    profilesRepository.getAll()
  ]);

  const profileFirstSessionMap = new Map<number, number>();
  for (const p of profilesRaw) {
    try {
      const ps = JSON.parse(p.Stats || '{}');
      if (Array.isArray(ps.sessionIds) && ps.sessionIds.length > 0)
        profileFirstSessionMap.set(p.ID, ps.sessionIds[0]);
    } catch { /* malformed */ }
  }

  const statsMap = calculateSessionStats(sessionEntries, profileFirstSessionMap);
  const entryStats = statsMap.get(String(sessionId));
  const cancelledRegular = sessionEntries.filter(e => e[ENTRY_CANCELLED] && e.Labels?.includes('Regular')).length;
  const statsPayload: Record<string, number | MediaStatus | undefined> = {
    count: entryStats?.registrations || 0,
    hours: entryStats ? Math.round(entryStats.hours * 10) / 10 : 0,
    media: preservedMedia.media ?? 0,
    new: entryStats?.newCount || 0,
    child: entryStats?.childCount || 0,
    regular: entryStats?.regularCount || 0,
    cancelledRegular,
    eventbrite: entryStats?.eventbriteCount || 0,
  };
  if (preservedMedia.mediaStatus !== undefined) {
    statsPayload.mediaStatus = preservedMedia.mediaStatus;
  }
  await sessionsRepository.updateStats(sessionId, statsPayload);
  console.log(`[Stats] Session ${sessionId} targeted stats update in ${Date.now() - start}ms`);
}

function preservedMediaFromStats(raw: string | undefined): { media?: number; mediaStatus?: MediaStatus } {
  try {
    const p = JSON.parse(raw || '{}');
    return { media: p.media, mediaStatus: p.mediaStatus };
  } catch {
    return {};
  }
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024, files: 10 }
});

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'video/mp4', 'video/quicktime', 'video/x-m4v'
]);

async function entryProfileEmailsIncludeSessionEmail(
  entryProfileId: number | undefined,
  sessionEmail: string | undefined
): Promise<boolean> {
  if (entryProfileId === undefined) return false;
  const normalized = sessionEmail?.trim().toLowerCase();
  if (!normalized) return false;
  const profile = await profilesRepository.getById(entryProfileId);
  if (!profile) return false;
  return parseEmails(profile.Email).includes(normalized);
}

/** When we already have the SharePoint profile row (e.g. from getAll), avoid an extra lookup */
function entryProfileEmailsIncludeSessionEmailSync(
  rawProfile: { Email?: string } | undefined,
  sessionEmail: string | undefined
): boolean {
  if (!rawProfile) return false;
  const normalized = sessionEmail?.trim().toLowerCase();
  if (!normalized) return false;
  return parseEmails(rawProfile.Email).includes(normalized);
}


router.get('/entries/recent', async (req: Request, res: Response) => {
  try {
    const since = String(req.query.since || '24h');
    const hoursMap: Record<string, number> = { '24h': 24, '48h': 48, '7d': 168 };
    const hours = hoursMap[since] ?? 24;
    const cutoff = new Date(Date.now() - hours * 60 * 60 * 1000);

    // Fetch both recently created entries and recently cancelled entries in parallel
    const [rawRecent, rawCancelled, rawSessions, rawGroups, rawProfiles] = await Promise.all([
      entriesRepository.getRecent(cutoff),
      entriesRepository.getRecentlyCancelled(cutoff),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      profilesRepository.getAll(),
    ]);

    const sessionMap = new Map(rawSessions.map(s => [s.ID, s]));
    const groupMap = new Map(rawGroups.map(g => [g.ID, g]));
    const profileMap = new Map(rawProfiles.map((p: any) => [p.ID, p]));

    // Merge, deduplicate by ID (an entry could appear in both if cancelled after being recently created)
    const seenIds = new Set<number>();
    const allRaw = [...rawRecent, ...rawCancelled].filter(e => {
      if (seenIds.has(e.ID)) return false;
      seenIds.add(e.ID);
      return true;
    });

    const entries = validateArray(allRaw, validateEntry, 'Entry');

    function sortKey(e: typeof entries[0]): number {
      // Cancelled entries sort by Cancelled date; new sign-ups sort by Created date
      const ts = e.Cancelled ? new Date(e.Cancelled).getTime() : new Date(e.Created).getTime();
      return ts;
    }

    const recent: RecentSignupResponse[] = entries
      .filter(e => e[ENTRY_CANCELLED] || !e.Labels?.includes('Regular'))
      .sort((a, b) => sortKey(b) - sortKey(a))
      .slice(0, 50)
      .flatMap(e => {
        const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
        if (sessionId === undefined) return [];
        const session = sessionMap.get(sessionId);
        if (!session) return [];
        const groupId = safeParseLookupId(session[GROUP_LOOKUP]);
        if (groupId === undefined) return [];
        const group = groupMap.get(groupId);
        if (!group) return [];
        const name = e[PROFILE_DISPLAY] || 'Unknown';
        const vid = safeParseLookupId(e[PROFILE_LOOKUP]);
        const slug = vid !== undefined ? profileSlug(name, vid) : undefined;
        const profile = vid !== undefined ? profileMap.get(vid) : undefined;
        const profileStats = JSON.parse(profile?.[PROFILE_STATS] || '{}');
        const isNew = Array.isArray(profileStats.sessionIds) && profileStats.sessionIds[0] === sessionId && !e.Labels?.includes('Regular');
        return [{
          id: e.ID,
          volunteerName: name,
          volunteerSlug: slug,
          date: session.Date,
          groupKey: group.Title,
          groupName: group.Name || group.Title,
          notes: e.Notes,
          checkedIn: e.Checked || false,
          hours: parseHours(e.Hours),
          count: e.Count || 1,
          isGroup: profile?.IsGroup || false,
          isMember: profileStats.isMember === true,
          cardStatus: profileStats.cardStatus ?? undefined,
          hasProfileWarning: profileStats.warnings?.length ? true : undefined,
          accompanyingAdultId: safeParseLookupId(e.AccompanyingAdultLookupId),
          cancelled: e.Cancelled || undefined,
          labels: e.Labels,
          isNew: isNew || undefined,
          noPhoto: profileStats.noPhoto === true || undefined,
          isFirstAiderAvailable: profileStats.isFirstAider === true || undefined,
          isDofE: profileStats.isDofE === true || undefined,
          eventbriteAttendeeId: e[ENTRY_EVENTBRITE_ATTENDEE_ID] || undefined,
        }];
      });

    res.json({ success: true, data: recent } as ApiResponse<RecentSignupResponse[]>);
  } catch (error: any) {
    console.error('Error fetching recent entries:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch recent entries', message: error.message });
  }
});

router.get('/entries', async (req: Request, res: Response) => {
  try {
    const q = req.query.q ? String(req.query.q).toLowerCase() : '';
    const accompanyingAdult = req.query.accompanyingAdult ? String(req.query.accompanyingAdult) : '';
    const filterAdultId = req.query.accompanyingAdultId ? parseInt(String(req.query.accompanyingAdultId), 10) : null;
    const filterProfileId = req.query.profileId ? parseInt(String(req.query.profileId), 10) : null;
    // cancelled filter: 'true' = only cancelled, 'false'/'omitted' = only active, 'all' = both
    const cancelledFilter = req.query.cancelled ? String(req.query.cancelled) : 'false';
    // fy filter: 'future' | 'rolling' | 'FY####' | 'all' (omit = no filter)
    const fyParam = req.query.fy ? String(req.query.fy) : '';
    const todayStr = ukToday();
    const rollingStart = ukYearAgo();

    const [rawEntries, rawSessions, rawGroups, rawProfiles] = await Promise.all([
      entriesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      profilesRepository.getAll()
    ]);

    const sessionMap = new Map(rawSessions.map(s => [s.ID, s]));
    const groupMap = new Map(rawGroups.map(g => [g.ID, g]));
    const profileMap = new Map(rawProfiles.map(p => [p.ID, p]));

    const entries = validateArray(rawEntries, validateEntry, 'Entry');

    const showTrackerAccess =
      req.session.user?.role === 'admin' || req.session.user?.role === 'checkin';

    const results: EntryListItemResponse[] = entries
      .flatMap(e => {
        const sessionId = safeParseLookupId(e[SESSION_LOOKUP]);
        if (sessionId === undefined) return [];
        const session = sessionMap.get(sessionId);
        if (!session) return [];
        const groupId = safeParseLookupId(session[GROUP_LOOKUP]);
        if (groupId === undefined) return [];
        const group = groupMap.get(groupId);
        if (!group) return [];

        // Apply FY filter on session date
        if (fyParam && fyParam !== 'all') {
          const sessionDate = session.Date.substring(0, 10);
          if (fyParam === 'future' && sessionDate < todayStr) return [];
          else if (fyParam === 'rolling' && (sessionDate < rollingStart || sessionDate > todayStr)) return [];
          else if (fyParam.startsWith('FY')) {
            const fyYear = parseInt(fyParam.replace('FY', ''), 10);
            if (calculateFinancialYear(new Date(session.Date)) !== fyYear) return [];
          }
        }

        // Apply cancelled filter
        const isCancelled = !!e.Cancelled;
        if (cancelledFilter === 'false' && isCancelled) return [];
        if (cancelledFilter === 'true' && !isCancelled) return [];

        if (q && !String(e.Notes || '').toLowerCase().includes(q)) return [];

        const hasAdult = !!e.AccompanyingAdultLookupId;
        if (accompanyingAdult === 'empty' && hasAdult) return [];
        if (accompanyingAdult === 'notempty' && !hasAdult) return [];
        if (filterAdultId !== null && Number(e.AccompanyingAdultLookupId) !== filterAdultId) return [];

        const profileId = safeParseLookupId(e[PROFILE_LOOKUP]);
        if (filterProfileId !== null && profileId !== filterProfileId) return [];
        const profile = profileId !== undefined ? profileMap.get(profileId) : undefined;
        const profileStats = JSON.parse(profile?.[PROFILE_STATS] || '{}');
        const name = e[PROFILE_DISPLAY] || 'Unknown';
        const slug = profileId !== undefined ? profileSlug(name, profileId) : undefined;

        return [{
          id: e.ID,
          profileId,
          volunteerName: name,
          volunteerSlug: slug,
          date: session.Date,
          groupKey: group.Title,
          groupName: group.Name || group.Title,
          notes: e.Notes,
          checkedIn: e.Checked || false,
          hours: parseHours(e.Hours),
          count: e.Count || 1,
          isGroup: profile?.IsGroup || false,
          isMember: profileStats.isMember === true,
          cardStatus: profileStats.cardStatus ?? undefined,
          isDofE: profileStats.isDofE === true || undefined,
          hasProfileWarning: profileStats.warnings?.length ? true : undefined,
          hasAccompanyingAdult: hasAdult,
          accompanyingAdultId: safeParseLookupId(e.AccompanyingAdultLookupId),
          cancelled: e.Cancelled || undefined,
          labels: e.Labels,
          eventbriteAttendeeId: e[ENTRY_EVENTBRITE_ATTENDEE_ID] || undefined,
          ...(showTrackerAccess ? { trackerAccess: trackerAccessForProfileUser(profile?.User) } : {}),
        }];
      })
      .sort((a, b) => b.date.localeCompare(a.date));

    res.json({ success: true, data: results } as ApiResponse<EntryListItemResponse[]>);
  } catch (error: any) {
    console.error('Error fetching entries list:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch entries', message: error.message });
  }
});

router.post('/entries/bulk', async (req: Request, res: Response) => {
  try {
    const { profileIds, sessionId } = req.body;
    if (!Array.isArray(profileIds) || profileIds.length === 0) {
      res.status(400).json({ success: false, error: 'profileIds array is required' });
      return;
    }
    const sid = parseInt(String(sessionId), 10);
    if (isNaN(sid)) {
      res.status(400).json({ success: false, error: 'sessionId is required and must be a number' });
      return;
    }

    const today = ukToday();
    const [rawSessions, rawProfiles] = await Promise.all([
      sessionsRepository.getAll(),
      profilesRepository.getAll(),
    ]);

    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const spSession = sessions.find(s => s.ID === sid);
    if (!spSession?.Date) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }
    if (spSession.Date < today) {
      res.status(400).json({ success: false, error: 'Session has already passed' });
      return;
    }

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profileMap = new Map(profiles.map(p => [p.ID, p]));
    const requestedIds = profileIds
      .map((id: unknown) => parseInt(String(id), 10))
      .filter((id: number) => !isNaN(id));

    const sessionEntries = await entriesRepository.getBySessionIds([sid]);
    const existingProfileIds = new Set(
      sessionEntries
        .map(e => safeParseLookupId(e[PROFILE_LOOKUP]))
        .filter((id): id is number => id !== undefined)
    );

    const preservedMedia = preservedMediaFromStats(spSession[SESSION_STATS]);
    let created = 0;
    let skipped = 0;

    for (const profileId of requestedIds) {
      const profile = profileMap.get(profileId);
      if (!profile?.ID || profile.IsGroup) {
        skipped++;
        continue;
      }
      if (existingProfileIds.has(profileId)) {
        skipped++;
        continue;
      }
      await entriesRepository.create({
        [SESSION_LOOKUP]: String(sid),
        [PROFILE_LOOKUP]: String(profileId),
      });
      existingProfileIds.add(profileId);
      created++;
      computeAndSaveProfileStats(profileId).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${profileId}:`, err)
      );
    }

    computeAndSaveSessionStats(sid, preservedMedia).catch(err =>
      console.error(`[Stats] Failed session stats for bulk entries on session ${sid}:`, err)
    );

    res.json({ success: true, data: { created, skipped } } as ApiResponse<{ created: number; skipped: number }>);
  } catch (error: any) {
    console.error('Error bulk creating entries:', error);
    res.status(500).json({ success: false, error: 'Failed to bulk create entries', message: error.message });
  }
});

// GET /entries/:id — entry detail by SharePoint ID
router.get('/entries/:id', async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.id), 10);
    if (isNaN(entryId)) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }

    const [rawGroups, rawSessions, rawEntries, rawProfiles] = await Promise.all([
      groupsRepository.getAll(),
      sessionsRepository.getAll(),
      entriesRepository.getAll(),
      profilesRepository.getAll()
    ]);

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const spEntry = entries.find(e => e.ID === entryId);
    if (!spEntry) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }

    // Self-service users may only view entries whose profile Email list contains their login email
    if (req.session.user?.role === 'selfservice') {
      const entryProfileId = safeParseLookupId(spEntry[PROFILE_LOOKUP]);
      const rawProfile = entryProfileId !== undefined
        ? (rawProfiles as any[]).find((p: any) => p.ID === entryProfileId)
        : undefined;
      if (!entryProfileEmailsIncludeSessionEmailSync(rawProfile, req.session.user.email)) {
        res.status(403).json({ success: false, error: 'Not your entry' });
        return;
      }
    }

    const sessionId = safeParseLookupId(spEntry[SESSION_LOOKUP]);
    const spSession = sessionId !== undefined
      ? (validateArray(rawSessions, validateSession, 'Session')).find(s => s.ID === sessionId)
      : undefined;
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const groupId = safeParseLookupId((spSession as any)[GROUP_LOOKUP]);
    const spGroup = (rawGroups as any[]).find((g: any) => g.ID === groupId);
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found' });
      return;
    }

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const volunteerId = safeParseLookupId(spEntry[PROFILE_LOOKUP]);
    const profile = volunteerId !== undefined ? profiles.find(p => p.ID === volunteerId) : undefined;

    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const sessionMap = new Map(sessions.map(s => [s.ID, s]));
    const fy = calculateCurrentFY();
    const lastFYStart = fy.startYear - 1;
    let calcThisFY = 0;
    let calcLastFY = 0;
    const volunteerEntries = volunteerId !== undefined
      ? entries.filter(e => safeParseLookupId(e[PROFILE_LOOKUP]) === volunteerId)
      : [];
    volunteerEntries.forEach(e => {
      const sid = safeParseLookupId(e[SESSION_LOOKUP]);
      if (sid === undefined) return;
      const sess = sessionMap.get(sid);
      if (!sess) return;
      const h = parseHours(e.Hours);
      const sessionFY = calculateFinancialYear(new Date(sess.Date));
      if (sessionFY === fy.startYear) calcThisFY += h;
      else if (sessionFY === lastFYStart) calcLastFY += h;
    });

    const group = convertGroup(spGroup);
    const emails = parseEmails(profile?.Email);

    const profileRecords = volunteerId !== undefined
      ? await recordsRepository.getByProfile(volunteerId)
      : [];
    const sessionDate = (spSession.Date || '').slice(0, 10);
    const { hasPrivacyConsent } = recordFlags(profileRecords, sessionDate);

    const vSlug2 = volunteerId !== undefined ? profileSlug(spEntry[PROFILE_DISPLAY], volunteerId) : undefined;
    const data: EntryDetailResponse = {
      id: spEntry.ID,
      volunteerName: spEntry[PROFILE_DISPLAY],
      volunteerSlug: vSlug2,
      volunteerEmail: emails[0],
      volunteerEmails: emails.length > 0 ? emails : undefined,
      volunteerEntryCount: volunteerEntries.length,
      isGroup: profile?.IsGroup || false,
      hoursLastFY: Math.round(calcLastFY * 10) / 10,
      hoursThisFY: Math.round(calcThisFY * 10) / 10,
      count: spEntry.Count || 1,
      hours: parseHours(spEntry.Hours),
      checkedIn: spEntry.Checked || false,
      notes: spEntry.Notes,
      date: spSession.Date,
      groupKey: group.lookupKeyName,
      groupName: group.displayName,
      sessionDisplayName: spSession.Name || spSession.Title,
      hasPrivacyConsent,
      labels: spEntry.Labels
    };

    res.json({ success: true, data } as ApiResponse<EntryDetailResponse>);
  } catch (error: any) {
    console.error('Error fetching entry detail by ID:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch entry detail', message: error.message });
  }
});

router.patch('/entries/:id', async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.id), 10);
    if (isNaN(entryId)) {
      res.status(400).json({ success: false, error: 'Invalid entry ID' });
      return;
    }

    const { checkedIn, count, hours, notes, accompanyingAdultId, cancelled, labels, eventbriteAttendeeId } = req.body;

    if (req.session.user?.role === 'selfservice') {
      for (const k of Object.keys(req.body ?? {})) {
        if (k !== 'cancelled') {
          res.status(403).json({ success: false, error: 'Not permitted' });
          return;
        }
      }
      if (cancelled !== true) {
        res.status(403).json({ success: false, error: 'Not permitted' });
        return;
      }

      const spEntrySelf = await entriesRepository.getById(entryId);
      if (!spEntrySelf) {
        res.status(404).json({ success: false, error: 'Entry not found' });
        return;
      }
      const entryProfileId = safeParseLookupId(spEntrySelf[PROFILE_LOOKUP]);
      if (!(await entryProfileEmailsIncludeSessionEmail(entryProfileId, req.session.user.email))) {
        res.status(403).json({ success: false, error: 'Not your entry' });
        return;
      }

      const selfFields: Record<string, any> = {};
      if (!spEntrySelf[ENTRY_CANCELLED]) {
        selfFields[ENTRY_CANCELLED] = new Date().toISOString();
      }

      const sessionIdSelf = safeParseLookupId(spEntrySelf[SESSION_LOOKUP]);
      let preservedMediaSelf: { media?: number; mediaStatus?: MediaStatus } = {};
      if (sessionIdSelf !== undefined) {
        const spSessionSelf = await sessionsRepository.getById(sessionIdSelf);
        if (!spSessionSelf) {
          res.status(404).json({ success: false, error: 'Session not found' });
          return;
        }
        const todayStr = ukToday();
        if ((spSessionSelf.Date || '').slice(0, 10) < todayStr) {
          res.status(400).json({ success: false, error: 'Session has already passed' });
          return;
        }
        preservedMediaSelf = preservedMediaFromStats(spSessionSelf[SESSION_STATS]);
      } else {
        res.status(404).json({ success: false, error: 'Session not found' });
        return;
      }

      if (Object.keys(selfFields).length > 0) {
        await entriesRepository.updateFields(entryId, selfFields);
      }

      if (sessionIdSelf !== undefined) {
        computeAndSaveSessionStats(sessionIdSelf, preservedMediaSelf).catch(err =>
          console.error(`[Stats] Failed session stats for entry ${entryId}:`, err)
        );
      }
      if (entryProfileId !== undefined && selfFields[ENTRY_CANCELLED] !== undefined) {
        computeAndSaveProfileStats(entryProfileId).catch(err =>
          console.error(`[Stats] Failed targeted profile update for profile ${entryProfileId}:`, err)
        );
      }

      res.json({ success: true } as ApiResponse<void>);
      return;
    }

    const fields: Record<string, any> = {};

    if (typeof cancelled === 'boolean') {
      // Edit Entry always sends `cancelled`; only a real change counts (permission cancelEntries)
      const existing = await entriesRepository.getById(entryId);
      if (!existing) {
        res.status(404).json({ success: false, error: 'Entry not found' });
        return;
      }
      const change = cancelledChange(cancelled, existing[ENTRY_CANCELLED]);
      if (change.kind === 'set') {
        if (!can(req.session.user?.role, 'cancelEntries')) {
          res.status(403).json({ success: false, error: 'Not permitted to cancel or un-cancel bookings' });
          return;
        }
        fields[ENTRY_CANCELLED] = change.value;
      }
    }

    if (typeof checkedIn === 'boolean') {
      fields.Checked = checkedIn;
    }
    if (count !== undefined) {
      const countNum = parseInt(String(count), 10);
      if (isNaN(countNum) || countNum < 0) {
        res.status(400).json({ success: false, error: 'Count must be a non-negative integer' });
        return;
      }
      fields.Count = countNum;
    }
    if (hours !== undefined) {
      // A blank Hours box (or null) means no hours
      const hoursNum = hours === '' || hours === null ? 0 : parseFloat(String(hours));
      if (isNaN(hoursNum) || hoursNum < 0) {
        res.status(400).json({ success: false, error: 'Hours must be a non-negative number' });
        return;
      }
      fields.Hours = hoursNum;
    }
    if (typeof notes === 'string') {
      fields.Notes = notes;
    }
    if (eventbriteAttendeeId !== undefined) {
      fields[ENTRY_EVENTBRITE_ATTENDEE_ID] = typeof eventbriteAttendeeId === 'string' && eventbriteAttendeeId.trim() ? eventbriteAttendeeId.trim() : null;
    }
    if (accompanyingAdultId !== undefined) {
      if (accompanyingAdultId !== null) {
        const adultIdNum = parseInt(String(accompanyingAdultId), 10);
        if (isNaN(adultIdNum) || adultIdNum <= 0) {
          res.status(400).json({ success: false, error: 'accompanyingAdultId must be a positive integer or null' });
          return;
        }
        fields.AccompanyingAdultLookupId = adultIdNum;
      } else {
        fields.AccompanyingAdultLookupId = null;
      }
    }

    const hasLabels = Array.isArray(labels);
    if (Object.keys(fields).length === 0 && !hasLabels) {
      res.status(400).json({ success: false, error: 'No valid fields to update' });
      return;
    }

    // Read session ID + existing media count — direct Graph calls, bypass cache entirely
    const spEntry = await entriesRepository.getById(entryId);
    const sessionId = spEntry ? safeParseLookupId(spEntry[SESSION_LOOKUP]) : undefined;
    let preservedMedia: { media?: number; mediaStatus?: MediaStatus } = {};
    if (sessionId !== undefined) {
      const spSession = await sessionsRepository.getById(sessionId);
      preservedMedia = preservedMediaFromStats(spSession?.[SESSION_STATS]);
    }

    const profileId = spEntry ? safeParseLookupId(spEntry[PROFILE_LOOKUP]) : undefined;

    if (Object.keys(fields).length > 0) {
      await entriesRepository.updateFields(entryId, fields);
    }

    if (hasLabels) {
      await entriesRepository.updateLabels(entryId, labels);
    }

    if (sessionId !== undefined) {
      computeAndSaveSessionStats(sessionId, preservedMedia).catch(err =>
        console.error(`[Stats] Failed session stats for entry ${entryId}:`, err)
      );
    }
    // Hours changes and cancellations affect profile stats
    if (profileId !== undefined && (fields.Hours !== undefined || fields[ENTRY_CANCELLED] !== undefined)) {
      computeAndSaveProfileStats(profileId).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${profileId}:`, err)
      );
    }

    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error updating entry:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update entry',
      message: error.message
    });
  }
});

router.delete('/entries/:id', async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.id), 10);
    if (isNaN(entryId)) {
      res.status(400).json({ success: false, error: 'Invalid entry ID' });
      return;
    }

    // Direct Graph call to get the entry — no cache scan
    const entry = await entriesRepository.getById(entryId);
    if (!entry) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }

    // Hard delete (permission deleteEntries) is only permitted on already-cancelled entries
    if (!can(req.session.user?.role, 'deleteEntries')) {
      res.status(403).json({ success: false, error: 'Only admins can delete entries — use cancel instead' });
      return;
    }
    if (!entry[ENTRY_CANCELLED]) {
      res.status(400).json({ success: false, error: 'Entry must be cancelled before it can be deleted' });
      return;
    }

    // Read existing media count before delete clears the cache
    const sessionId = safeParseLookupId(entry[SESSION_LOOKUP]);
    let preservedMedia: { media?: number; mediaStatus?: MediaStatus } = {};
    if (sessionId !== undefined) {
      const spSession = await sessionsRepository.getById(sessionId);
      preservedMedia = preservedMediaFromStats(spSession?.[SESSION_STATS]);
    }

    const profileId = safeParseLookupId(entry[PROFILE_LOOKUP]);

    await entriesRepository.delete(entryId);

    if (sessionId !== undefined) {
      computeAndSaveSessionStats(sessionId, preservedMedia).catch(err =>
        console.error(`[Stats] Failed targeted update for session ${sessionId}:`, err)
      );
    }
    if (profileId !== undefined) {
      computeAndSaveProfileStats(profileId).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${profileId}:`, err)
      );
    }

    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error deleting entry:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete entry',
      message: error.message
    });
  }
});

router.post('/sessions/:group/:date/entries', async (req: Request, res: Response) => {
  try {
    const groupKey = String(req.params.group).toLowerCase();
    const dateParam = String(req.params.date);
    const { profileId, notes } = req.body;
    const volunteerId: number = profileId;

    if (!volunteerId || typeof volunteerId !== 'number') {
      res.status(400).json({ success: false, error: 'profileId is required and must be a number' });
      return;
    }

    const [rawGroups, rawSessions, rawProfiles] = await Promise.all([
      groupsRepository.getAll(),
      sessionsRepository.getAll(),
      profilesRepository.getAll()
    ]);

    const spGroup = findGroupByKey(rawGroups, groupKey);
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found' });
      return;
    }

    const spSession = findSessionByGroupAndDate(rawSessions, spGroup.ID, dateParam);
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profile = profiles.find(p => p.ID === volunteerId);
    if (!profile) {
      res.status(404).json({ success: false, error: 'Volunteer not found' });
      return;
    }

    if (req.session.user?.role === 'selfservice') {
      // Self-service users may only create entries for a Profile whose Email list contains their login email
      if (!entryProfileEmailsIncludeSessionEmailSync(profile as any, req.session.user.email)) {
        res.status(403).json({ success: false, error: 'You can only register yourself' });
        return;
      }
      if (new Date(spSession.Date) < new Date()) {
        res.status(400).json({ success: false, error: 'Session has already passed' });
        return;
      }
      const sessionEntries = await entriesRepository.getBySessionIds([spSession.ID]);
      // A previously cancelled booking should not block re-booking.
      const alreadyRegistered = (sessionEntries as any[]).some(e =>
        safeParseLookupId(e[PROFILE_LOOKUP]) === volunteerId && !e[ENTRY_CANCELLED]
      );
      if (alreadyRegistered) {
        res.status(409).json({ success: false, error: 'Already registered for this session' });
        return;
      }
    }

    const fields: Record<string, any> = {
      [SESSION_LOOKUP]: String(spSession.ID),
      [PROFILE_LOOKUP]: String(profile.ID)
    };
    const entryNotes = typeof notes === 'string' && notes.trim() ? notes : undefined;
    if (entryNotes) fields.Notes = entryNotes;

    const preservedMedia = preservedMediaFromStats(spSession[SESSION_STATS]);

    const id = await entriesRepository.create(fields);

    computeAndSaveSessionStats(spSession.ID, preservedMedia).catch(err =>
      console.error(`[Stats] Failed session stats for entry ${id}:`, err)
    );
    computeAndSaveProfileStats(volunteerId).catch(err =>
      console.error(`[Stats] Failed targeted profile update for profile ${volunteerId}:`, err)
    );

    res.json({ success: true, data: { id } });
  } catch (error: any) {
    console.error('Error creating entry:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create entry',
      message: error.message
    });
  }
});

router.post('/sessions/:group/:date/refresh', async (req: Request, res: Response) => {
  try {
    const groupKey = String(req.params.group).toLowerCase();
    const dateParam = String(req.params.date);

    const [rawGroups, rawSessions, rawEntries, rawProfiles, rawRegulars, rawRecords] = await Promise.all([
      groupsRepository.getAll(),
      sessionsRepository.getAll(),
      entriesRepository.getAll(),
      profilesRepository.getAll(),
      regularsRepository.getAll(),
      recordsRepository.getAll()
    ]);

    const spGroup = findGroupByKey(rawGroups, groupKey);
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found' });
      return;
    }

    const spSession = findSessionByGroupAndDate(rawSessions, spGroup.ID, dateParam);
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const todayStr = ukToday();
    if ((spSession.Date || '').slice(0, 10) < todayStr && req.session.user?.role !== 'admin') {
      res.status(400).json({ success: false, error: 'Cannot refresh a past session' });
      return;
    }

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    let sessionEntries = entries.filter(e => safeParseLookupId(e[SESSION_LOOKUP]) === spSession.ID);
    const existingVolunteerIds = new Set(
      sessionEntries.map(e => safeParseLookupId(e[PROFILE_LOOKUP])).filter((id): id is number => id !== undefined)
    );

    let addedRegulars = 0;
    let addedFromEventbrite = 0;
    let newProfiles = 0;
    let updatedRecords = 0;
    const eventbriteWarnings: string[] = [];

    const isFutureSession = (spSession.Date || '').slice(0, 10) >= ukToday();

    // Step 1: Add missing regulars; update accompanying adult on existing entries if needed
    const groupRegulars = rawRegulars.filter(r => safeParseLookupId(r[GROUP_LOOKUP]) === spGroup.ID);
    for (const regular of groupRegulars) {
      const vid = safeParseLookupId(regular[PROFILE_LOOKUP]);
      if (vid === undefined) continue;
      if (!existingVolunteerIds.has(vid)) {
        const entryFields: Record<string, any> = {
          [SESSION_LOOKUP]: String(spSession.ID),
          [PROFILE_LOOKUP]: String(vid),
        };
        const regularAdultId = safeParseLookupId(regular.AccompanyingAdultLookupId);
        if (regularAdultId !== undefined) entryFields[ACCOMPANYING_ADULT_LOOKUP] = String(regularAdultId);
        if (isFutureSession) entryFields[ENTRY_LABELS] = ['Regular'];
        await entriesRepository.create(entryFields);
        existingVolunteerIds.add(vid);
        addedRegulars++;
      } else {
        const existingEntry = sessionEntries.find(e => safeParseLookupId(e[PROFILE_LOOKUP]) === vid);
        if (existingEntry) {
          const patchFields: Record<string, any> = {};
          const regularAdultId = safeParseLookupId(regular.AccompanyingAdultLookupId);
          if (regularAdultId !== undefined && safeParseLookupId(existingEntry.AccompanyingAdultLookupId) === undefined) {
            patchFields[ACCOMPANYING_ADULT_LOOKUP] = String(regularAdultId);
          }
          if (isFutureSession && !existingEntry.Labels?.includes('Regular')) {
            patchFields[ENTRY_LABELS] = [...(existingEntry.Labels || []), 'Regular'];
          }
          if (Object.keys(patchFields).length > 0) {
            await entriesRepository.updateFields(existingEntry.ID, patchFields);
          }
        }
      }
    }

    // Step 2: Sync Eventbrite attendees (if session has an Eventbrite ID)
    if (spSession.EventbriteEventID) {
      const eventId = spSession.EventbriteEventID;
      const [attendees, cancelledAttendees, config, schedule] = await Promise.all([
        getAttendees(eventId),
        getCancelledAttendees(eventId),
        getEventConfigCheck(eventId, spSession.Title || eventId).catch(() => null),
        getEventSchedule(eventId).catch(() => null),
      ]);
      if (config) {
        if (!config.hasChildTicket) eventbriteWarnings.push('No child ticket was found.');
        if (!config.hasPrivacyConsentQuestion) eventbriteWarnings.push('The Personal Data Consent question is missing.');
        if (!config.hasPhotoConsentQuestion) eventbriteWarnings.push('The Photo and Video Consent question is missing.');
        if (!config.consentQuestionsPerAttendee) eventbriteWarnings.push('No per-attendee consent question was detected.');
      } else {
        eventbriteWarnings.push('Eventbrite ticket and question settings could not be checked.');
      }

      const start = schedule?.start?.local;
      const end = schedule?.end?.local;
      const eventLength = (Date.parse(`${end}Z`) - Date.parse(`${start}Z`)) / 3_600_000;
      if (start && end && eventLength > 0) {
        const date = dateParam;
        const { time, length } = sessionScheduleFields(spSession);
        const startDay = start.slice(0, 10);
        const startTime = start.slice(11, 16);
        if (startDay !== date || startTime !== time || Math.round(eventLength * 60) !== Math.round(length * 60)) {
          eventbriteWarnings.push(`Schedule differs. Tracker: ${date}, ${formatSessionTimeRangeProse(time, length)}. Eventbrite: ${startDay} ${startTime} to ${end.replace('T', ' ').slice(0, 16)}.`);
        }
      } else {
        eventbriteWarnings.push('The Eventbrite schedule could not be checked.');
      }
      console.log(`[Refresh] Session ${spSession.ID} (${spSession.EventbriteEventID}): ${attendees.length} attendees, ${cancelledAttendees.length} cancelled`);

      // Re-fetch so syncAttendeesForSession sees regulars added in Step 1
      const freshForEB = await entriesRepository.getBySessionIds([spSession.ID]);
      const ebResult = await syncAttendeesForSession(
        spSession.ID, attendees, validateArray(freshForEB, validateEntry, 'Entry'), profiles, rawRecords, new Map(), cancelledAttendees
      );
      addedFromEventbrite += ebResult.newEntries;
      newProfiles += ebResult.newProfiles;
      updatedRecords += ebResult.newRecords + ebResult.updatedRecords;
    }

    // Re-fetch entries since steps 1+2 may have added new ones; rebuild volunteer ID set for stats
    const freshEntries = await entriesRepository.getAll();
    const freshValidEntries = validateArray(freshEntries, validateEntry, 'Entry');
    sessionEntries = freshValidEntries.filter(e => safeParseLookupId(e[SESSION_LOOKUP]) === spSession.ID);
    for (const e of sessionEntries) {
      const vid = safeParseLookupId(e[PROFILE_LOOKUP]);
      if (vid !== undefined) existingVolunteerIds.add(vid);
    }

    // Update stats in dependency order: Profile → Session
    const preservedMedia = preservedMediaFromStats(spSession[SESSION_STATS]);

    await Promise.all([...existingVolunteerIds].map(vid =>
      computeAndSaveProfileStats(vid).catch(err =>
        console.error(`[Stats] Failed profile stats for profile ${vid}:`, err)
      )
    ));

    await computeAndSaveSessionStats(spSession.ID, preservedMedia).catch(err =>
      console.error(`[Stats] Failed session stats after refresh:`, err)
    );

    console.log(`[Refresh] Done: ${addedRegulars} regulars added, ${addedFromEventbrite} eventbrite, ${newProfiles} new profiles, ${updatedRecords} records`);
    res.json({
      success: true,
      data: { addedRegulars, addedFromEventbrite, newProfiles, updatedRecords, eventbriteWarnings }
    });
  } catch (error: any) {
    console.error('Error refreshing session:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to refresh session',
      message: error.message
    });
  }
});

router.post('/sessions/:group/:date/stats', async (req: Request, res: Response) => {
  try {
    const groupKey = String(req.params.group).toLowerCase();
    const dateParam = String(req.params.date);

    const [rawGroups, rawSessions] = await Promise.all([
      groupsRepository.getAll(),
      sessionsRepository.getAll()
    ]);

    const spGroup = findGroupByKey(rawGroups, groupKey);
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found' });
      return;
    }

    const spSession = findSessionByGroupAndDate(rawSessions, spGroup.ID, dateParam);
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const preservedMedia = preservedMediaFromStats(spSession[SESSION_STATS]);

    await computeAndSaveSessionStats(spSession.ID, preservedMedia);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Error updating session stats:', error);
    res.status(500).json({ success: false, error: 'Failed to update session stats', message: error.message });
  }
});

router.delete('/sessions/:group/:date/unchecked-entries', async (req: Request, res: Response) => {
  try {
    const groupKey = String(req.params.group).toLowerCase();
    const dateParam = String(req.params.date);

    const [rawGroups, rawSessions, rawEntries] = await Promise.all([
      groupsRepository.getAll(),
      sessionsRepository.getAll(),
      entriesRepository.getAll()
    ]);

    const spGroup = findGroupByKey(rawGroups, groupKey);
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found' });
      return;
    }

    const spSession = findSessionByGroupAndDate(rawSessions, spGroup.ID, dateParam);
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const sessionEntries = rawEntries.filter(e => safeParseLookupId(e[SESSION_LOOKUP]) === spSession.ID);
    const unchecked = sessionEntries.filter(e => !e.Checked);

    const preservedMedia = preservedMediaFromStats(spSession[SESSION_STATS]);

    const uncheckedProfileIds = unchecked
      .map(e => safeParseLookupId(e[PROFILE_LOOKUP]))
      .filter((id): id is number => id !== undefined);

    await Promise.all(unchecked.map(e => entriesRepository.delete(e.ID)));

    if (unchecked.length > 0) {
      computeAndSaveSessionStats(spSession.ID, preservedMedia).catch(err =>
        console.error(`[Stats] Failed targeted update after removing no-shows for session ${spSession.ID}:`, err)
      );
      for (const vid of uncheckedProfileIds) {
        computeAndSaveProfileStats(vid).catch(err =>
          console.error(`[Stats] Failed targeted profile update for profile ${vid}:`, err)
        );
      }
    }

    res.json({ success: true, data: { deleted: unchecked.length } });
  } catch (error: any) {
    console.error('Error deleting unchecked entries:', error);
    res.status(500).json({ success: false, error: 'Failed to delete entries', message: error.message });
  }
});

router.get('/entries/:id/upload-context', async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.id), 10);
    if (isNaN(entryId) || entryId <= 0) {
      res.status(400).json({ success: false, error: 'Invalid entry ID' });
      return;
    }

    const [rawEntries, rawSessions, rawGroups, rawProfiles] = await Promise.all([
      entriesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      profilesRepository.getAll()
    ]);

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const rawEntry = entries.find(e => e.ID === entryId);
    if (!rawEntry) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }

    const profileId = safeParseLookupId(rawEntry[PROFILE_LOOKUP]);
    const rawProfileRow = profileId !== undefined
      ? (rawProfiles as any[]).find((p: any) => p.ID === profileId)
      : undefined;

    if (req.session.user?.role === 'selfservice') {
      if (!entryProfileEmailsIncludeSessionEmailSync(rawProfileRow, req.session.user.email)) {
        res.status(403).json({ success: false, error: 'Not your entry' });
        return;
      }
    }

    const sessionId = safeParseLookupId(rawEntry[SESSION_LOOKUP]);
    const spSession = sessionId !== undefined
      ? (rawSessions as any[]).find((s: any) => s.ID === sessionId)
      : undefined;
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const groupId = safeParseLookupId(spSession[GROUP_LOOKUP]);
    const spGroup = groupId !== undefined
      ? (rawGroups as any[]).find((g: any) => g.ID === groupId)
      : undefined;
    const group = spGroup ? convertGroup(spGroup) : null;

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profile = profileId !== undefined ? profiles.find(p => p.ID === profileId) : undefined;

    const data: EntryUploadContextResponse = {
      entryId: rawEntry.ID,
      sessionId: sessionId!,
      sessionName: spSession.Name || spSession.Title || group?.displayName || '',
      date: spSession.Date,
      groupKey: group?.lookupKeyName || '',
      groupName: group?.displayName || group?.lookupKeyName || '',
      profileName: profile?.Title || rawEntry[PROFILE_DISPLAY] || 'Volunteer',
      uploadsPublicDefault: req.session.user?.role === 'admin' || req.session.user?.role === 'checkin',
    };

    res.json({ success: true, data } as ApiResponse<EntryUploadContextResponse>);
  } catch (error: any) {
    console.error('Error fetching upload context:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch upload context', message: error.message });
  }
});

router.post('/entries/:id/photos', upload.array('photos', 10), async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.id), 10);
    if (isNaN(entryId) || entryId <= 0) {
      res.status(400).json({ success: false, error: 'Invalid entry ID' });
      return;
    }

    const [rawEntries, rawSessions, rawGroups, rawProfiles] = await Promise.all([
      entriesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      profilesRepository.getAll()
    ]);

    const entries = validateArray(rawEntries, validateEntry, 'Entry');
    const rawEntry = entries.find(e => e.ID === entryId);
    if (!rawEntry) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }

    const profileId = safeParseLookupId(rawEntry[PROFILE_LOOKUP]);
    const rawProfileRowPhotos = profileId !== undefined
      ? (rawProfiles as any[]).find((p: any) => p.ID === profileId)
      : undefined;

    if (req.session.user?.role === 'selfservice') {
      if (!entryProfileEmailsIncludeSessionEmailSync(rawProfileRowPhotos, req.session.user.email)) {
        res.status(403).json({ success: false, error: 'Not your entry' });
        return;
      }
    }

    const sessionId = safeParseLookupId(rawEntry[SESSION_LOOKUP]);
    const spSession = sessionId !== undefined
      ? (rawSessions as any[]).find((s: any) => s.ID === sessionId)
      : undefined;
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found' });
      return;
    }

    const groupId = safeParseLookupId(spSession[GROUP_LOOKUP]);
    const spGroup = groupId !== undefined
      ? (rawGroups as any[]).find((g: any) => g.ID === groupId)
      : undefined;
    const group = spGroup ? convertGroup(spGroup) : null;

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const profile = profileId !== undefined ? profiles.find(p => p.ID === profileId) : undefined;
    const profileName = profile?.Title || rawEntry[PROFILE_DISPLAY] || 'Volunteer';

    const driveId = mediaDriveId();
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ success: false, error: 'No files provided' });
      return;
    }

    const groupKey = (group?.lookupKeyName || '').toLowerCase();
    const date = spSession.Date;
    const role = req.session.user?.role;
    const uploadsPublicDefault = role === 'admin' || role === 'checkin';
    const folderPath = `${groupKey}/${date}`;
    let uploaded = 0;

    for (const file of files) {
      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        console.warn(`[Upload] Rejected ${file.originalname}: unsupported type ${file.mimetype}`);
        continue;
      }
      const takenAt = exifDate(file.buffer) ?? new Date();
      const filename = mediaFilename(file.originalname, profileName, takenAt);
      const uploadedItem = await sharePointClient.uploadFile(driveId, `${folderPath}/${filename}`, file.buffer, file.mimetype);
      await sharePointClient.updateMediaItemFields(driveId, uploadedItem.id, { IsPublic: uploadsPublicDefault });
      uploaded++;
    }

    if (uploaded > 0) {
      sharePointClient.clearMediaFolderCache(folderPath);
      sharePointClient.clearCacheByPrefix(`media-counts-${groupKey}`);
      // Update session Stats with fresh media count (fire-and-forget)
      if (sessionId !== undefined) {
        refreshSessionMediaStats(sessionId, groupKey, date).catch(err => {
          console.error(`[Stats] Failed targeted update after upload for session ${sessionId}:`, err);
        });
      }
    }

    res.json({ success: true, data: { uploaded } });
  } catch (error: any) {
    console.error('Error uploading photos:', error);
    res.status(500).json({ success: false, error: 'Upload failed', message: error.message });
  }
});

router.post('/entries/:entryId/notify', async (req: Request, res: Response) => {
  try {
    const entryId = parseInt(String(req.params.entryId), 10);
    if (isNaN(entryId)) {
      res.status(400).json({ success: false, error: 'Invalid entry ID' });
      return;
    }

    const spEntry = await entriesRepository.getById(entryId);
    if (!spEntry) {
      res.status(404).json({ success: false, error: 'Entry not found' });
      return;
    }
    if (spEntry[ENTRY_CANCELLED]) {
      res.status(400).json({ success: false, error: 'Entry is cancelled' });
      return;
    }

    const profileId = safeParseLookupId(spEntry[PROFILE_LOOKUP]);
    const sessionId = safeParseLookupId(spEntry[SESSION_LOOKUP]);

    const [allProfiles, allSessions, allGroups] = await Promise.all([
      profilesRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
    ]);

    const profile = profileId !== undefined ? allProfiles.find(p => p.ID === profileId) : undefined;
    const primaryEmail = profile ? parseEmails(profile.Email)[0] : undefined;
    if (!primaryEmail) {
      res.status(400).json({ success: false, error: 'No email address on this profile' });
      return;
    }

    const spSession = sessionId !== undefined ? allSessions.find(s => s.ID === sessionId) : undefined;
    if (!spSession) {
      res.status(404).json({ success: false, error: 'Session not found for this entry' });
      return;
    }

    const groupId = safeParseLookupId(spSession[GROUP_LOOKUP] as unknown as string);
    const spGroup = groupId !== undefined ? allGroups.find(g => g.ID === groupId) : undefined;
    if (!spGroup) {
      res.status(404).json({ success: false, error: 'Group not found for this session' });
      return;
    }

    if (!profile) {
      res.status(404).json({ success: false, error: 'Profile not found for this entry' });
      return;
    }

    const templateId = Number(req.body?.templateId);
    const template = Number.isInteger(templateId)
      ? await templatesRepository.getForContext(templateId, 'Session')
      : undefined;
    if (!template) {
      res.status(400).json({ success: false, error: 'Choose a session email template' });
      return;
    }

    const preview = req.body?.preview === true;
    const toEmail = preview ? (req.session.user?.email || primaryEmail) : primaryEmail;

    // check: true only checks the recipient may be emailed, sending nothing. "Send all" checks
    // every recipient first, so a slot refuses the whole send rather than part of it.
    if (req.body?.check === true) {
      await assertSafeRecipient(toEmail);
      res.json({ success: true, data: { sent: 0 } } as ApiResponse<{ sent: number }>);
      return;
    }

    const sessionEntries = await entriesRepository.getBySessionIds([spSession.ID]);
    const profileRecords = profileId !== undefined
      ? await recordsRepository.getByProfile(profileId)
      : [];

    const base = requestOrigin(req);
    const vars = buildSessionTemplateVars(spEntry, spSession, profile, spGroup, sessionEntries, base, profileRecords);
    const { subject, html, text } = await renderEmail(template, vars);

    await sendEmail({ to: toEmail, subject, html, text });

    res.json({ success: true, data: { sent: 1 } } as ApiResponse<{ sent: number }>);
  } catch (error: any) {
    console.error('Error sending entry notify email:', error);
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

export = router;
