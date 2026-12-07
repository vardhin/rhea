import { realpathSync } from 'node:fs';
import { HOME } from './util.ts';

/** Paths the explorer/preview must never expose (credentials, keys, browser profiles). */
const BLOCK = [
	/\/\.ssh(\/|$)/,
	/\/\.gnupg(\/|$)/,
	/\/\.password-store(\/|$)/,
	/\/\.local\/share\/keyrings(\/|$)/,
	/\/\.pki(\/|$)/,
	/\/\.aws(\/|$)/,
	/\/\.kube(\/|$)/,
	/\/\.docker\/config\.json$/,
	/\/\.config\/(google-chrome[^/]*|chromium|BraveSoftware|mozilla)(\/|$)/,
	/\/\.mozilla(\/|$)/,
	/\/\.env(\.[^/]*)?$/,
	/\/auth(\.lock)?\.json$/,
	/\/\.credentials\.json$/,
	/credential/i,
	/secret/i,
	/\/\.netrc$/,
	/\/\.git-credentials$/,
	/\/\.pypirc$/,
	/\/\.npmrc$/,
	/\/id_[a-z0-9]+(\.pub)?$/,
	/\.(pem|key|p12|pfx|keystore|jks|kdbx|gpg|asc)$/i,
	/\/gpu\.txt$/
];

export const isBlocked = (p: string) => BLOCK.some((r) => r.test(p));

/** Resolve a path and make sure it is inside $HOME (or /tmp) and not a secret. Returns null if not allowed. */
export function safePath(p: string | null): string | null {
	if (!p) return null;
	if (p === '~' || p.startsWith('~/')) p = HOME + p.slice(1);
	if (!p.startsWith('/')) return null;
	let real: string;
	try {
		real = realpathSync(p);
	} catch {
		return null;
	}
	if (!(real === HOME || real.startsWith(HOME + '/') || real.startsWith('/tmp/'))) return null;
	if (isBlocked(real) || isBlocked(p)) return null;
	return real;
}
