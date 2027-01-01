/**
 * Records routes: the States (for Add and Edit), add, edit, delete and bulk add, and the Tools
 * Records CSV. Every route checks a permission (types/permissions.ts);
 * route-permissions.test.ts fails if one doesn't.
 */

import express, { Request, Response, Router } from 'express';
import { validateEditFields } from '../middleware/validate-edit-fields';
import { recordsRepository } from '../services/repositories/records-repository';
import { profilesRepository } from '../services/repositories/profiles-repository';
import { sessionsRepository } from '../services/repositories/sessions-repository';
import { entriesRepository } from '../services/repositories/entries-repository';
import {
  validateArray,
  validateProfile,
  validateSession,
  validateEntry,
  calculateCurrentFY,
  calculateFinancialYear,
  safeParseLookupId,
  parseHours,
  profileSlug,
} from '../services/data-layer';
import { PROFILE_LOOKUP, SESSION_LOOKUP } from '../services/field-names';
import { statesRepository } from '../services/repositories/states-repository';
import { computeAndSaveProfileStats } from '../services/profile-stats';
import { can } from '../../types/permissions';
import { currentRecords, recordSubtypeSources, recordProfileId, recordType, toRecordResponse } from '../services/records';
import { prepareBulkRecords, prepareConsentSave, prepareRecordEdit, prepareRecordSave, saveRecord } from '../services/record-writer';
import { isConsentType } from '../../types/record-form';
import { consentEmails } from '../services/consent';
import { requirePermission } from '../middleware/require-permission';
import { ukToday } from '../../types/uk-date';
import type { ApiResponse } from '../../types/sharepoint';
import type { RecordListItemResponse, RecordListResponse, RecordResponse } from '../../types/api-responses';
import { recordDateText } from '../../types/record-state';

const router: Router = express.Router();

router.get('/records', requirePermission('viewRecords'), async (req: Request, res: Response) => {
  try {
    const [rawRecords, rawProfiles] = await Promise.all([
      recordsRepository.getAll(),
      profilesRepository.getAll()
    ]);
    const today = ukToday();
    const profiles = new Map(rawProfiles.map(p => [p.ID, p]));
    const allowExport = can(req.session.user?.role, 'exportRecords');

    const data: RecordListItemResponse[] = rawRecords.map(r => {
      const profileId = recordProfileId(r);
      const profile = profileId === undefined ? undefined : profiles.get(profileId);
      return {
        ...toRecordResponse(r, today),
        profileId,
        profileName: profile?.Title,
        profileEmail: allowExport ? profile?.Email : undefined,
        profileSlug: profile ? profileSlug(profile.Title, profile.ID) : undefined,
      };
    });

    const response: RecordListResponse = { success: true, count: data.length, data };
    res.json(response);
  } catch (error: any) {
    console.error('Error fetching records:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch records', message: error.message });
  }
});

router.get('/profiles/records/options', requirePermission('viewRecordOptions'), async (req: Request, res: Response) => {
  try {
    // The States list: Add and Edit offer each Type's States
    const states = (await statesRepository.getStates()).slice().sort((a, b) => a.id - b.id);
    const subtypes = req.query.subtypes === '1' && can(req.session.user?.role, 'editRecords')
      ? recordSubtypeSources(await recordsRepository.getAll())
      : undefined;
    res.json({ success: true, data: { states, subtypes } });
  } catch (error: any) {
    console.error('Error fetching record options:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch record options' });
  }
});

router.post('/profiles/:id/records', requirePermission('editRecords'), validateEditFields('type', 'state', 'date', 'start', 'end', 'subtype', 'notes'), async (req: Request, res: Response) => {
  try {
    const profileId = Number(req.params.id);
    if (!Number.isSafeInteger(profileId) || profileId < 1) {
      res.status(400).json({ success: false, error: 'Invalid profile ID' });
      return;
    }
    const states = await statesRepository.getStates();
    const save = isConsentType(req.body.type)
      ? prepareConsentSave(profileId, req.body, await recordsRepository.getByProfile(profileId), states)
      : prepareRecordSave({ intent: 'add', profileId }, req.body, states);
    if (typeof save === 'string') {
      res.status(400).json({ success: false, error: save });
      return;
    }
    const created = await saveRecord(save);
    computeAndSaveProfileStats(profileId).catch(err =>
      console.error(`[Stats] Failed targeted profile update for profile ${profileId}:`, err)
    );
    const record = toRecordResponse(created, ukToday());
    res.json({ success: true, data: { id: created.ID, record } } as ApiResponse<{ id: number; record: RecordResponse }>);
  } catch (error: any) {
    console.error('Error creating record:', error);
    res.status(500).json({ success: false, error: 'Failed to create record', message: error.message });
  }
});

router.patch('/records/:id', requirePermission('editRecords'), validateEditFields('intent', 'state', 'date', 'notes', 'subtype', 'start', 'end'), async (req: Request, res: Response) => {
  try {
    const recordId = Number(req.params.id);
    if (!Number.isSafeInteger(recordId) || recordId < 1) {
      res.status(400).json({ success: false, error: 'Invalid record ID' });
      return;
    }
    // Look up the Record (its Profile, and its Type for a new State) before the write clears the cache
    const allRecordsForPatch = await recordsRepository.getAll();
    const recordForPatch = allRecordsForPatch.find(r => r.ID === recordId);
    const patchProfileId = recordForPatch ? recordProfileId(recordForPatch) : undefined;
    if (!recordForPatch) {
      res.status(404).json({ success: false, error: 'Record not found' });
      return;
    }
    const save = prepareRecordEdit(recordForPatch, req.body, await statesRepository.getStates());
    if (typeof save === 'string') {
      res.status(400).json({ success: false, error: save });
      return;
    }
    const saved = await saveRecord(save);
    if (patchProfileId !== undefined) {
      computeAndSaveProfileStats(patchProfileId).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${patchProfileId}:`, err)
      );
    }
    const record = toRecordResponse(saved, ukToday());
    res.json({ success: true, data: { record } } as ApiResponse<{ record?: RecordResponse }>);
  } catch (error: any) {
    console.error('Error updating record:', error);
    res.status(500).json({ success: false, error: 'Failed to update record', message: error.message });
  }
});

router.delete('/records/:id', requirePermission('editRecords'), async (req: Request, res: Response) => {
  try {
    const recordId = parseInt(String(req.params.id), 10);
    if (isNaN(recordId)) {
      res.status(400).json({ success: false, error: 'Invalid record ID' });
      return;
    }
    // Look up profile ID from cache before the write clears it
    const allRecordsForDelete = await recordsRepository.getAll();
    const recordForDelete = allRecordsForDelete.find(r => r.ID === recordId);
    const deleteProfileId = recordForDelete ? recordProfileId(recordForDelete) : undefined;

    await recordsRepository.delete(recordId);
    if (deleteProfileId !== undefined) {
      computeAndSaveProfileStats(deleteProfileId).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${deleteProfileId}:`, err)
      );
    }
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error deleting record:', error);
    res.status(500).json({ success: false, error: 'Failed to delete record', message: error.message });
  }
});

router.post('/records/bulk', requirePermission('bulkEditRecords'), validateEditFields('profileIds', 'type', 'state', 'date'), async (req: Request, res: Response) => {
  try {
    const { profileIds, type, state, date } = req.body;
    if (!Array.isArray(profileIds) || profileIds.length === 0) {
      res.status(400).json({ success: false, error: 'profileIds array is required' });
      return;
    }
    if (!type || !state) {
      res.status(400).json({ success: false, error: 'type and state are required' });
      return;
    }

    const [records, states] = await Promise.all([recordsRepository.getAll(), statesRepository.getStates()]);
    const addresses = new Map<number, string[]>();
    if (isConsentType(type)) {
      for (const profile of await profilesRepository.getAll()) {
        addresses.set(profile.ID, consentEmails(req.session.user, profile.Email));
      }
    }
    const saves = prepareBulkRecords(profileIds, { type, state, date: date ?? ukToday() }, records, states, addresses);
    if (typeof saves === 'string') {
      res.status(400).json({ success: false, error: saves });
      return;
    }
    let created = 0;
    let updated = 0;
    for (const save of saves) {
      const saved = await saveRecord(save);
      if (save.intent === 'add') created++;
      else updated++;
      const id = recordProfileId(saved)!;
      computeAndSaveProfileStats(id).catch(err =>
        console.error(`[Stats] Failed targeted profile update for profile ${id}:`, err)
      );
    }

    res.json({ success: true, data: { created, updated } } as ApiResponse<{ created: number; updated: number }>);
  } catch (error: any) {
    console.error('Error bulk updating records:', error);
    res.status(500).json({ success: false, error: 'Failed to bulk update records', message: error.message });
  }
});

router.get('/records/export', requirePermission('exportRecords'), async (req: Request, res: Response) => {
  try {
    const [rawRecords, rawProfiles, rawSessions, rawEntries] = await Promise.all([
      recordsRepository.getAll(),
      profilesRepository.getAll(),
      sessionsRepository.getAll(),
      entriesRepository.getAll()
    ]);

    const profiles = validateArray(rawProfiles, validateProfile, 'Profile');
    const sessions = validateArray(rawSessions, validateSession, 'Session');
    const entries = validateArray(rawEntries, validateEntry, 'Entry');

    // Build session map and FY info for hours calculation
    const sessionMap = new Map(sessions.map(s => [s.ID, s]));
    const fy = calculateCurrentFY();
    const lastFYStart = fy.startYear - 1;

    // Calculate hours per profile
    const hoursMap = new Map<number, { thisFY: number; lastFY: number }>();
    for (const e of entries) {
      const pid = safeParseLookupId(e[PROFILE_LOOKUP]);
      const sid = safeParseLookupId(e[SESSION_LOOKUP]);
      if (pid === undefined || sid === undefined) continue;
      const sess = sessionMap.get(sid);
      if (!sess) continue;
      const h = parseHours(e.Hours);
      const sessionFY = calculateFinancialYear(new Date(sess.Date));
      if (!hoursMap.has(pid)) hoursMap.set(pid, { thisFY: 0, lastFY: 0 });
      const hours = hoursMap.get(pid)!;
      if (sessionFY === fy.startYear) hours.thisFY += h;
      else if (sessionFY === lastFYStart) hours.lastFY += h;
    }

    // Group records by profile ID
    const recordsByProfile = new Map<number, Map<string, string>>();
    const allTypes = new Set<string>();
    const today = ukToday();
    for (const r of currentRecords(rawRecords)) {
      const pid = recordProfileId(r)!;
      const type = recordType(r);
      allTypes.add(type);
      if (!recordsByProfile.has(pid)) recordsByProfile.set(pid, new Map());
      const shown = toRecordResponse(r, today);
      const date = recordDateText(shown);
      recordsByProfile.get(pid)!.set(type, date ? shown.label + ' · ' + date : shown.label);
    }

    // Sort types alphabetically
    const sortedTypes = [...allTypes].sort();

    // Build CSV — only profiles that have at least one record
    const profileIds = [...recordsByProfile.keys()];
    const profileMap = new Map(profiles.map(p => [p.ID, p]));

    const csvHeader = ['Name', 'Email', 'Hours Last FY', 'Hours This FY', ...sortedTypes]
      .map(h => '"' + h.replace(/"/g, '""') + '"').join(',');

    const csvRows = profileIds
      .map(pid => {
        const profile = profileMap.get(pid);
        if (!profile) return null;
        const name = (profile.Title || '').replace(/"/g, '""');
        const email = (profile.Email || '').replace(/"/g, '""');
        const hours = hoursMap.get(pid) || { thisFY: 0, lastFY: 0 };
        const lastFY = Math.round(hours.lastFY * 10) / 10;
        const thisFY = Math.round(hours.thisFY * 10) / 10;
        const recs = recordsByProfile.get(pid)!;
        const typeCols = sortedTypes.map(t => {
          const val = recs.get(t) ?? '';
          return `"${val.replace(/"/g, '""')}"`;
        });
        return `"${name}","${email}",${lastFY},${thisFY},${typeCols.join(',')}`;
      })
      .filter(Boolean);

    // Sort by name
    csvRows.sort((a, b) => a!.localeCompare(b!));

    const csv = [csvHeader, ...csvRows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${today} DTV Records.csv"`);
    res.send('\uFEFF' + csv);
  } catch (error: any) {
    console.error('Error exporting records CSV:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to export records',
      message: error.message
    });
  }
});

export = router;
