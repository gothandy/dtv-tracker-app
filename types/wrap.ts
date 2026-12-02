export const WRAP_PATH = '/wrap';
export const WRAP_TITLE = 'Your 2026 DTV Wrap';

export function isWrapReturnPath(path?: string): boolean {
  const pathname = path?.split(/[?#]/, 1)[0];
  return pathname === WRAP_PATH || pathname === `${WRAP_PATH}/`;
}
