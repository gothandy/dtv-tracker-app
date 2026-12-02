import { randomInt } from 'crypto';
import express, { Request, Response, Router } from 'express';
/// <reference path="../../types/express-session.d.ts" />
import { sendEmail } from '../../services/graph-mail';
import { assertSafeRecipient, UnsafeRecipientError } from '../../services/email-safe-list';
import { appKeyProblemMessage } from '../../services/entra-auth-errors';
import { resolvePersonalSession } from '../../services/personal-auth';
import { createAuthToken, setLoginCookie } from '../../services/auth-store';
import { safeReturnPath } from '../../services/safe-return';
import { isWrapReturnPath, WRAP_TITLE } from '../../../types/wrap';
import { isEmailRateLimited, recordEmailSent } from '../../services/email-rate-limiter';

const router: Router = express.Router();

interface CodeEntry { code: string; expires: number; attempts: number }
const codeStore = new Map<string, CodeEntry>();
const MAX_ATTEMPTS = 5;
const CODE_TTL_MS = 15 * 60 * 1000;

type CodeCheckResult =
  | { ok: true; displayName: string }
  | { ok: false; status: number; error: string };

async function resolveVerifyCode(email: string, code: string, userAgent?: string, res?: Response): Promise<CodeCheckResult> {
  const entry = codeStore.get(email);
  if (!entry || Date.now() > entry.expires) {
    codeStore.delete(email);
    return { ok: false, status: 401, error: 'That code has expired or could not be found. Request a new code and try again.' };
  }

  entry.attempts++;
  if (entry.attempts > MAX_ATTEMPTS) {
    codeStore.delete(email);
    return { ok: false, status: 401, error: 'Too many incorrect attempts. Request a new code to continue.' };
  }

  if (entry.code !== code) {
    return { ok: false, status: 401, error: 'That code does not match. Check the 4 digits and try again.' };
  }

  codeStore.delete(email);

  const result = await resolvePersonalSession(email, '', '');
  if (!result.ok) {
    return { ok: false, status: 401, error: 'No account found for that email address.' };
  }

  let rawToken: string;
  try {
    rawToken = await createAuthToken(result.sessionUser.profileId!, 'Email Code', email, userAgent);
  } catch (err: any) {
    console.error('[Verify] createAuthToken error:', err.message);
    return { ok: false, status: 500, error: 'Sign-in failed. Please try again.' };
  }

  if (res) {
    setLoginCookie(res, rawToken);
    res.setHeader('Cache-Control', 'no-store');
  }
  return { ok: true, displayName: result.sessionUser.displayName };
}

// POST /auth/verify/send â€” generate a 4-digit code, store it, send it by email
// Body: { destination: string, returnTo?: string }
router.post('/verify/send', async (req: Request, res: Response) => {
  const email = (req.body?.destination as string || '').trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'A valid email address is required' });
    return;
  }

  if (isEmailRateLimited()) {
    res.status(429).json({ error: "We've sent too many sign-in emails recently. Please wait a while and try again." });
    return;
  }

  // Outside production, refuse an address off the safe list before storing anything for it.
  try {
    await assertSafeRecipient(email);
  } catch (err: any) {
    if (err instanceof UnsafeRecipientError) {
      res.status(403).json({ error: err.message });
      return;
    }
    const keyProblem = appKeyProblemMessage(err);
    console.error('[Verify] safe-list check error:', err.message);
    res.status(keyProblem ? 503 : 500).json({ error: keyProblem ?? 'Failed to send verification email. Please try again.' });
    return;
  }

  const code = String(randomInt(1000, 10000));
  // One code per email â€” delete any previous entry (expired or not) before storing the new one.
  // Expired entries for abandoned requests stay in the map until the same email sends again or
  // /check is called; at volunteer-app scale this is acceptable without a sweep timer.
  codeStore.delete(email);
  codeStore.set(email, { code, expires: Date.now() + CODE_TTL_MS, attempts: 0 });

  const returnTo = req.body?.returnTo;
  const safeReturnTo = safeReturnPath(returnTo);

  // Link in the email opens the login page with code pre-filled â€” user reviews and hits enter.
  const base = `${req.protocol}://${req.get('host')}`;
  const loginUrl = `${base}/login`;
  const callbackUrl = safeReturnTo
    ? `${loginUrl}?method=code&email=${encodeURIComponent(email)}&code=${code}&returnTo=${encodeURIComponent(safeReturnTo)}`
    : `${loginUrl}?method=code&email=${encodeURIComponent(email)}&code=${code}`;

  try {
    const isWrap = isWrapReturnPath(safeReturnTo);
    const purpose = isWrap ? 'DTV Wrap code' : 'verification code';
    const signIn = isWrap ? 'View your 2026 DTV Wrap' : `Sign in with ${code}`;
    const subject = isWrap ? `${WRAP_TITLE} code` : `DTV Tracker verification code ${code}`;
    const html = `<p style="font-size:2em;font-weight:700;letter-spacing:0.1em">${code}</p>
                  <p>Your ${purpose} expires in 15 minutes.</p>
                  <p>Return to DTV Tracker and enter your code, or click the button below.</p>
                  <p><a href="${callbackUrl}" style="display:inline-block;padding:12px 24px;background:#4FAF4A;color:white;border-radius:6px;text-decoration:none;font-weight:600;">${signIn}</a></p>
                  <p style="color:#888;font-size:0.85em">If you did not request this, you can safely ignore this email.</p>`;
    const text = `Your ${purpose} is ${code}\n\nThis code expires in 15 minutes. Return to DTV Tracker and enter your code, or use this link:\n\n${callbackUrl}\n\nIf you did not request this, you can safely ignore this email.`;
    await sendEmail({ to: email, subject, html, text });
    recordEmailSent();
    res.json({ ok: true });
  } catch (err: any) {
    console.error('[Verify] sendEmail error:', err.message);
    codeStore.delete(email);   // nothing was sent, so nothing to check against
    if (err instanceof UnsafeRecipientError) {
      res.status(403).json({ error: err.message });
      return;
    }
    // The app's own key switched off (e.g. a slot overnight) or its secret expired: say so.
    const keyProblem = appKeyProblemMessage(err);
    if (keyProblem) {
      res.status(503).json({ error: keyProblem });
      return;
    }
    res.status(500).json({ error: 'Failed to send verification email. Please try again.' });
  }
});

// POST /auth/verify/check â€” verify a code entered in the browser tab
// Body: { email: string, code: string }
router.post('/verify/check', async (req: Request, res: Response) => {
  const email = (req.body?.email as string || '').trim().toLowerCase();
  const code = (req.body?.code as string || '').trim();

  if (!email || !code) {
    res.status(400).json({ error: 'Email and code are required' });
    return;
  }

  const result = await resolveVerifyCode(email, code, req.headers['user-agent'], res);
  if (result.ok) {
    res.json({ ok: true, flashName: result.displayName });
  } else {
    res.status(result.status).json({ error: result.error });
  }
});

export = router;
