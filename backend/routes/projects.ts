import express, { Request, Response, Router } from 'express';
import { validateEditFields } from '../middleware/validate-edit-fields';
import path from 'path';
import multer from 'multer';
/// <reference path="../types/express-session.d.ts" />
import { projectsRepository } from '../services/repositories/projects-repository';
import { sessionsRepository } from '../services/repositories/sessions-repository';
import { groupsRepository } from '../services/repositories/groups-repository';
import { regularsRepository } from '../services/repositories/regulars-repository';
import {
  validateArray,
  validateProject,
  convertProject,
  convertSession,
  deriveLimits,
  calculateFinancialYear,
  findProjectByKey,
  findTitleKeyClash,
  safeParseLookupId,
  extractMetadataTags,
  parseSessionStats,
} from '../services/data-layer';
import {
  GROUP_LOOKUP,
  PROJECT_LOOKUP,
  SESSION_NOTES,
  SESSION_METADATA,
  SESSION_COVER_MEDIA,
  SESSION_STATS,
  PROJECT_METADATA,
} from '../services/field-names';
import type {
  ProjectResponse,
  ProjectDetailResponse,
  ProjectAttachmentResponse,
  DocsTreeNode,
  SessionResponse,
} from '../../types/api-responses';
import type { ApiResponse } from '../../types/sharepoint';
import { sharePointClient } from '../services/sharepoint-client';
import { sharePoint } from '../config';
import { clearProjectDocsCache } from '../services/project-docs-cache';
import {
  getProjectDocsTree,
  clearProjectDocsTreeCache,
  projectDocUrlForFilename,
  projectKeysWithDocuments,
} from '../services/project-docs-service';
import { aggregateSessionStatsForScope } from '../services/session-entity-stats';
import { requirePermission } from '../middleware/require-permission';
import { normalizeMetadataTagsInput, updateListItemMetadata, type MetadataTag } from '../services/metadata-tags';
import type { SharePointSession } from '../../types/session';
import { ukToday } from '../../types/uk-date';

/** Top-level folder in the Documents library drive (same level as Backups/). */
function projectDocsFolderPath(key: string): string {
  return `Projects/${key}`;
}

function normalizeProjectKey(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Move Projects/{oldKey}/ → Projects/{newKey}/ when the list item key changes. */
async function migrateProjectDocsFolder(oldKey: string, newKey: string): Promise<void> {
  if (oldKey === newKey) return;

  const driveId = sharePoint.libraries.documents;
  const oldPath = projectDocsFolderPath(oldKey);
  const oldFolder = await sharePointClient.getDriveItemByPath(driveId, oldPath);
  if (!oldFolder?.folder) return;

  const newPath = projectDocsFolderPath(newKey);
  const dest = await sharePointClient.getDriveItemByPath(driveId, newPath);
  if (dest) {
    throw Object.assign(new Error(`Project folder "${newPath}" already exists`), { statusCode: 409 });
  }

  await sharePointClient.renameDriveItem(driveId, oldFolder.id, newKey);
  sharePointClient.clearDocsFolderCache(oldPath);
  sharePointClient.clearDocsFolderCache(newPath);
  clearProjectDocsCache(oldKey);
  clearProjectDocsCache(newKey);
  clearProjectDocsTreeCache(oldKey);
  clearProjectDocsTreeCache(newKey);
}

function safeProjectFilename(original: string): string {
  const base = path.basename(original).replace(/[^\w.\- ()]/g, '_').slice(0, 200);
  return base || 'document';
}

const PROJECT_DOC_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/csv',
  'image/jpeg',
  'image/png',
]);

const PROJECT_DOC_MAX_FILE_BYTES = 15 * 1024 * 1024;

const projectDocUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: PROJECT_DOC_MAX_FILE_BYTES, files: 10 },
});

const router: Router = express.Router();

function mapSessionsToResponses(
  projectSessions: SharePointSession[],
  projectKey: string,
  groupsRaw: Awaited<ReturnType<typeof groupsRepository.getAll>>,
  regularsRaw: Awaited<ReturnType<typeof regularsRepository.getAll>>
): SessionResponse[] {
  const groupKeyMap = new Map(groupsRaw.map(g => [g.ID, (g.Title || '').toLowerCase()]));
  const groupNameMap = new Map(groupsRaw.map(g => [g.ID, g.Name || g.Title || '']));
  const groupRegularsCountMap = new Map<number, number>();
  for (const r of regularsRaw) {
    const gid = safeParseLookupId(r[GROUP_LOOKUP]);
    if (gid !== undefined) groupRegularsCountMap.set(gid, (groupRegularsCountMap.get(gid) ?? 0) + 1);
  }
  const today = ukToday();

  return projectSessions
    .map(s => {
      const groupId = safeParseLookupId(s[GROUP_LOOKUP]);
      const date = s.Date!;
      const stats = parseSessionStats(s[SESSION_STATS]);
      const gKey = groupId !== undefined ? groupKeyMap.get(groupId) : undefined;
      return {
        id: s.ID,
        displayName: s.Name || undefined,
        description: s[SESSION_NOTES],
        date,
        groupId,
        groupKey: gKey,
        groupName: groupId !== undefined ? groupNameMap.get(groupId) : undefined,
        limits: deriveLimits(
          convertSession(s).limits,
          groupId !== undefined ? groupRegularsCountMap.get(groupId) : undefined,
          stats.cancelledRegular ?? 0
        ),
        stats,
        regularsCount: groupId !== undefined ? groupRegularsCountMap.get(groupId) : undefined,
        mediaCount: stats.media,
        coverUrl:
          s[SESSION_COVER_MEDIA] && gKey
            ? `/media/${gKey}/${date}/${s[SESSION_COVER_MEDIA]}`
            : undefined,
        financialYear: `FY${calculateFinancialYear(new Date(date))}`,
        isBookable: date >= today,
        eventbriteEventId: s.EventbriteEventID,
        metadata: (() => {
          const tags = extractMetadataTags(s[SESSION_METADATA]);
          return tags.length ? tags : undefined;
        })(),
        projectId: safeParseLookupId(s[PROJECT_LOOKUP]),
        projectKey,
      };
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/**
 * A status from a request: undefined if not given, null to clear it, or one of the
 * Status column's choices. Anything else is refused.
 */
async function requestedStatus(value: unknown): Promise<{ status?: string | null; error?: string }> {
  if (value === undefined) return {};
  if (value === null || value === '') return { status: null };
  const choices = await projectsRepository.statusChoices();
  if (typeof value === 'string' && choices.includes(value)) return { status: value };
  return { error: `Status must be one of: ${choices.join(', ')}` };
}

// POST /api/projects/bulk-status — set the status of the selected projects (Bulk actions).
router.post('/projects/bulk-status', requirePermission('bulkEditProjects'), async (req: Request, res: Response) => {
  try {
    const { projectIds } = req.body;
    if (!Array.isArray(projectIds) || projectIds.length === 0) {
      res.status(400).json({ success: false, error: 'projectIds array is required' });
      return;
    }
    // Every ID a whole positive number of an existing project, checked before any write.
    if (!projectIds.every(id => Number.isInteger(id) && id > 0)) {
      res.status(400).json({ success: false, error: 'projectIds must be project IDs (whole numbers)' });
      return;
    }
    const known = new Set((await projectsRepository.getAll()).map(p => p.ID));
    const unknown = projectIds.filter((id: number) => !known.has(id));
    if (unknown.length) {
      res.status(400).json({ success: false, error: `No project with ID ${unknown.join(', ')}` });
      return;
    }
    if (!('status' in req.body)) {
      res.status(400).json({ success: false, error: 'status is required (use null for no status)' });
      return;
    }
    const { status, error: statusError } = await requestedStatus(req.body.status);
    if (statusError) {
      res.status(400).json({ success: false, error: statusError });
      return;
    }

    let updated = 0;
    for (const id of new Set<number>(projectIds)) {
      await projectsRepository.updateFields(id, { Status: status ?? null });
      updated++;
    }
    res.json({ success: true, data: { updated } } as ApiResponse<{ updated: number }>);
  } catch (error: any) {
    console.error('Error bulk updating project statuses:', error);
    res.status(500).json({ success: false, error: 'Failed to update project statuses', message: error.message });
  }
});

// GET /api/projects/options — the Status column's choices, as set in SharePoint.
// GET /api/projects/documents — the keys of projects with documents (Projects by location report).
// Public, like the report: it only says which projects have documents, which are public too.
// Only current projects: a deleted project's folder stays in the library, and its name isn't public.
router.get('/projects/documents', async (_req: Request, res: Response) => {
  try {
    const [folders, projects] = await Promise.all([projectKeysWithDocuments(), projectsRepository.getAll()]);
    const current = new Set(projects.map(p => (p.Title || '').toLowerCase()));
    const keys = folders.filter(k => current.has(k));
    res.json({ success: true, data: { keys } } as ApiResponse<{ keys: string[] }>);
  } catch (error: any) {
    console.error('Error listing project documents:', error.message || error);
    res.status(500).json({ success: false, error: 'Failed to list project documents' });
  }
});

router.get('/projects/options', async (_req: Request, res: Response) => {
  try {
    const statuses = await projectsRepository.statusChoices();
    res.json({ success: true, data: { statuses } });
  } catch (error: any) {
    console.error('Error fetching project options:', error);
    res.status(500).json({ success: false, error: 'Failed to fetch project options' });
  }
});

/**
 * A project's tag from a request: null if not given, [] to clear it, or one tag. The
 * Projects list's Metadata column holds a single tag, so more than one is refused rather
 * than SharePoint silently keeping just one.
 */
function requestedProjectTag(metadata: unknown): { tags: MetadataTag[] | null; error?: string } {
  const tags = normalizeMetadataTagsInput(metadata);
  if (tags && tags.length > 1) return { tags: null, error: 'A project can have only one tag' };
  return { tags };
}

router.get('/projects', async (_req: Request, res: Response) => {
  try {
    const raw = await projectsRepository.getAll();
    const projects = validateArray(raw, validateProject, 'Project');

    const data: ProjectResponse[] = projects.map(sp => {
      const p = convertProject(sp);
      const metadata = extractMetadataTags(sp[PROJECT_METADATA]);
      return {
        id: p.sharePointId,
        key: (p.lookupKeyName || '').toLowerCase(),
        displayName: p.displayName,
        description: p.description,
        status: p.status,
        metadata: metadata.length ? metadata : undefined,
      };
    });

    res.json({ success: true, count: data.length, data } as ApiResponse<ProjectResponse[]>);
  } catch (error: any) {
    console.error('Error fetching projects:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch projects from SharePoint',
      message: error.message,
    });
  }
});

router.get('/projects/:key', async (req: Request, res: Response) => {
  try {
    const key = String(req.params.key).toLowerCase();

    const [rawProjects, rawSessions, rawGroups, rawRegulars] = await Promise.all([
      projectsRepository.getAll(),
      sessionsRepository.getAll(),
      groupsRepository.getAll(),
      regularsRepository.getAll(),
    ]);

    const spProject = findProjectByKey(rawProjects, key);
    if (!spProject) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    const project = convertProject(spProject);
    const projectId = spProject.ID;
    const metadata = extractMetadataTags(spProject[PROJECT_METADATA]);

    const projectSessions = rawSessions.filter(
      s => s.Date && safeParseLookupId(s[PROJECT_LOOKUP]) === projectId
    );

    const stats = aggregateSessionStatsForScope(projectSessions, { projectId }, { fyScope: 'all' });
    const sessions = mapSessionsToResponses(projectSessions, key, rawGroups, rawRegulars);
    const sharePointItemUrl = await sharePointClient.projectItemDispFormUrl(sharePoint.lists.projects, spProject.ID);
    const sharePointFolderUrl = await sharePointClient.getDriveFolderWebUrl(sharePoint.libraries.documents, projectDocsFolderPath(key));

    const data: ProjectDetailResponse = {
      id: project.sharePointId,
      key: (project.lookupKeyName || '').toLowerCase(),
      displayName: project.displayName,
      description: project.description,
      status: project.status,
      metadata: metadata.length ? metadata : undefined,
      stats,
      sessions,
      sharePointItemUrl,
      sharePointFolderUrl,
    };

    res.json({ success: true, data } as ApiResponse<ProjectDetailResponse>);
  } catch (error: any) {
    console.error('Error fetching project detail:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch project detail',
      message: error.message,
    });
  }
});

router.get('/projects/:key/attachments', async (req: Request, res: Response) => {
  const key = String(req.params.key).toLowerCase();

  try {
    const rawProjects = await projectsRepository.getAll();
    if (!findProjectByKey(rawProjects, key)) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    const data = await getProjectDocsTree(key);
    res.json({ success: true, data } as ApiResponse<DocsTreeNode[]>);
  } catch (error: any) {
    console.error('Error fetching project documents:', error.message || error);
    res.status(500).json({
      success: false,
      error: 'Failed to fetch project documents',
      message: error.message,
    });
  }
});

router.post('/projects/:key/attachments', requirePermission('uploadProjects'), (req: Request, res: Response, next: express.NextFunction) => {
  projectDocUpload.array('documents', 10)(req, res, (err: unknown) => {
    if (err) {
      const code = (err as { code?: string }).code;
      if (code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({
          success: false,
          error: 'File too large (maximum 15 MB per file)',
        });
        return;
      }
      next(err);
      return;
    }
    handleProjectDocUpload(req, res);
  });
});

async function handleProjectDocUpload(req: Request, res: Response) {
  const key = String(req.params.key).toLowerCase();

  try {
    const rawProjects = await projectsRepository.getAll();
    if (!findProjectByKey(rawProjects, key)) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    const files = req.files as Express.Multer.File[];
    if (!files?.length) {
      res.status(400).json({ success: false, error: 'No files provided' });
      return;
    }

    const driveId = sharePoint.libraries.documents;
    const folderPath = projectDocsFolderPath(key);
    const uploaded: ProjectAttachmentResponse[] = [];

    for (const file of files) {
      if (!PROJECT_DOC_MIMES.has(file.mimetype)) {
        console.warn(`[projects] Rejected ${file.originalname}: unsupported type ${file.mimetype}`);
        continue;
      }
      const filename = safeProjectFilename(file.originalname);
      const filePath = `${folderPath}/${filename}`;
      const item = await sharePointClient.uploadFile(driveId, filePath, file.buffer, file.mimetype);
      uploaded.push({
        id: item.id,
        name: item.name,
        url: projectDocUrlForFilename(key, item.name),
      });
    }

    if (!uploaded.length) {
      res.status(400).json({ success: false, error: 'No supported files uploaded' });
      return;
    }

    sharePointClient.clearDocsFolderCache(folderPath);
    sharePointClient.clearProjectDocsFolderCache(key);
    clearProjectDocsCache(key);
    clearProjectDocsTreeCache(key);
    res.json({ success: true, data: uploaded } as ApiResponse<ProjectAttachmentResponse[]>);
  } catch (error: any) {
    console.error('Error uploading project documents:', error.message || error);
    res.status(500).json({
      success: false,
      error: 'Failed to upload project documents',
      message: error.message,
    });
  }
}

router.delete('/projects/:key/attachments/:itemId', requirePermission('uploadProjects'), async (req: Request, res: Response) => {
  const key = String(req.params.key).toLowerCase();
  const itemId = String(req.params.itemId);

  if (!itemId || itemId.length > 256) {
    res.status(400).json({ success: false, error: 'Invalid document id' });
    return;
  }

  try {
    const rawProjects = await projectsRepository.getAll();
    if (!findProjectByKey(rawProjects, key)) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    const driveId = sharePoint.libraries.documents;
    await sharePointClient.deleteMediaItem(driveId, itemId);
    sharePointClient.clearDocsFolderCache(projectDocsFolderPath(key));
    sharePointClient.clearProjectDocsFolderCache(key);
    clearProjectDocsCache(key);
    clearProjectDocsTreeCache(key);
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error deleting project document:', error.message || error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete project document',
      message: error.message,
    });
  }
});

router.post('/projects', requirePermission('editProjects'), async (req: Request, res: Response) => {
  try {
    const { key, name, description } = req.body;
    const { status, error: statusError } = await requestedStatus(req.body.status);
    if (statusError) {
      res.status(400).json({ success: false, error: statusError });
      return;
    }

    const { tags, error: tagError } = requestedProjectTag(req.body.metadata);
    if (tagError) {
      res.status(400).json({ success: false, error: tagError });
      return;
    }

    if (!key || typeof key !== 'string' || !key.trim()) {
      res.status(400).json({ success: false, error: 'Key is required' });
      return;
    }
    if (!name || typeof name !== 'string' || !name.trim()) {
      res.status(400).json({ success: false, error: 'Display name is required' });
      return;
    }

    const keyNorm = key.trim().toLowerCase();
    const nameTrimmed = name.trim();
    const nameNorm = nameTrimmed.toLowerCase();

    const existing = await projectsRepository.getAll();
    const keyClash = findTitleKeyClash(existing, keyNorm);
    if (keyClash) {
      res.status(409).json({ success: false, error: `A project with key "${key.trim()}" already exists` });
      return;
    }
    const nameClash = existing.find(p => (p.Name || '').toLowerCase() === nameNorm);
    if (nameClash) {
      res.status(409).json({
        success: false,
        error: `A project with display name "${nameTrimmed}" already exists`,
      });
      return;
    }

    const fields: { Title: string; Name: string; Description?: string; Status?: string } = {
      Title: key.trim(),
      Name: nameTrimmed,
    };
    if (typeof description === 'string' && description.trim()) fields.Description = description.trim();
    if (status) fields.Status = status;

    const id = await projectsRepository.create(fields);
    if (tags?.length) await updateListItemMetadata(sharePoint.lists.projects, id, PROJECT_METADATA, tags);
    res.json({
      success: true,
      data: { id, key: fields.Title.toLowerCase(), displayName: fields.Name },
    });
  } catch (error: any) {
    console.error('Error creating project:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to create project',
      message: error.message,
    });
  }
});

router.patch('/projects/:key', requirePermission('editProjects'), validateEditFields('displayName', 'description', 'key', 'metadata', 'status'), async (req: Request, res: Response) => {
  try {
    const key = String(req.params.key).toLowerCase();
    const { displayName, description, key: newKeyRaw, metadata } = req.body;

    const fields: Record<string, unknown> = {};
    if (displayName !== undefined) {
      if (typeof displayName !== 'string' || !displayName.trim()) {
        res.status(400).json({ success: false, error: 'Display name is required' });
        return;
      }
      fields.Name = displayName.trim();
    }
    if (typeof description === 'string') fields.Description = description;
    const { status, error: statusError } = await requestedStatus(req.body.status);
    if (statusError) {
      res.status(400).json({ success: false, error: statusError });
      return;
    }
    if (status !== undefined) fields.Status = status;
    if (typeof newKeyRaw === 'string' && newKeyRaw.trim()) {
      if (/\s/.test(newKeyRaw.trim())) {
        res.status(400).json({ success: false, error: 'Key cannot contain spaces' });
        return;
      }
      fields.Title = newKeyRaw.trim();
    }

    const { tags: metadataTags, error: tagError } = requestedProjectTag(metadata);
    if (tagError) {
      res.status(400).json({ success: false, error: tagError });
      return;
    }

    if (Object.keys(fields).length === 0 && metadataTags === null) {
      res.status(400).json({ success: false, error: 'No valid fields to update' });
      return;
    }

    const rawProjects = await projectsRepository.getAll();
    const spProject = findProjectByKey(rawProjects, key);
    if (!spProject) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    if (typeof fields.Name === 'string') {
      const nameNorm = fields.Name.toLowerCase();
      const nameClash = rawProjects.find(
        p => p.ID !== spProject.ID && (p.Name || '').toLowerCase() === nameNorm,
      );
      if (nameClash) {
        res.status(409).json({
          success: false,
          error: `A project with display name "${fields.Name}" already exists`,
        });
        return;
      }
    }

    if (typeof fields.Title === 'string') {
      const keyClash = findTitleKeyClash(rawProjects, fields.Title, spProject.ID);
      if (keyClash) {
        res.status(409).json({
          success: false,
          error: `A project with key "${fields.Title}" already exists`,
        });
        return;
      }
    }

    const resultKey = fields.Title ? normalizeProjectKey(String(fields.Title)) : key;

    if (resultKey !== key) {
      try {
        await migrateProjectDocsFolder(key, resultKey);
      } catch (migrateErr: any) {
        const status = migrateErr.statusCode === 409 ? 409 : 502;
        res.status(status).json({
          success: false,
          error: migrateErr.message || 'Failed to move project documents folder',
        });
        return;
      }
    }

    if (Object.keys(fields).length > 0) {
      await projectsRepository.updateFields(spProject.ID, fields as Parameters<typeof projectsRepository.updateFields>[1]);
    }
    if (metadataTags !== null) {
      await updateListItemMetadata(sharePoint.lists.projects, spProject.ID, PROJECT_METADATA, metadataTags);
    }

    res.json({ success: true, data: { key: resultKey } } as ApiResponse<{ key: string }>);
  } catch (error: any) {
    console.error('Error updating project:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to update project',
      message: error.message,
    });
  }
});

router.delete('/projects/:key', requirePermission('deleteProjects'), async (req: Request, res: Response) => {
  try {
    const key = String(req.params.key).toLowerCase();
    const rawProjects = await projectsRepository.getAll();
    const spProject = findProjectByKey(rawProjects, key);
    if (!spProject) {
      res.status(404).json({ success: false, error: 'Project not found' });
      return;
    }

    await projectsRepository.delete(spProject.ID);
    res.json({ success: true } as ApiResponse<void>);
  } catch (error: any) {
    console.error('Error deleting project:', error);
    res.status(500).json({
      success: false,
      error: 'Failed to delete project',
      message: error.message,
    });
  }
});

export = router;
