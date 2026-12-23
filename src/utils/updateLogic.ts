export const DEFAULT_UPDATE_REPO = 'avacado-a/cadence-electron';

export const GITHUB_REPO_RE = /^[A-Za-z0-9_.-]{1,64}\/[A-Za-z0-9_.-]{1,100}$/;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

const SAFE_INSTALLER_RE = /^Cadence-(Setup|Portable)-[A-Za-z0-9._-]+\.exe$/i;

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256?: string;
  kind: 'installer' | 'portable';
}

export type UpdateState =
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'no-releases'
  | 'error';

export interface UpdateCheckResult {
  status: 'up-to-date' | 'available' | 'no-releases' | 'error';
  currentVersion: string;
  latestVersion?: string;
  releaseTag?: string;
  releaseName?: string;
  releaseUrl?: string;
  publishedAt?: string;
  releaseNotes?: string;
  repo: string;
  asset?: ReleaseAssetInfo;
  message?: string;
}

export interface UpdateProgressEvent {
  state: 'checking' | 'downloading' | 'verifying' | 'installing' | 'error';
  percent?: number;
  transferredBytes?: number;
  totalBytes?: number;
  message?: string;
}

export function isValidGithubRepo(repo: string): boolean {
  const trimmed = repo.trim();
  if (!GITHUB_REPO_RE.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  return true;
}

export function isAllowedGithubDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedGithubReleaseUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return parsed.hostname.toLowerCase() === 'github.com';
  } catch {
    return false;
  }
}

export function isSafeInstallerFilename(name: string): boolean {
  if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) return false;
  return SAFE_INSTALLER_RE.test(name);
}

interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease: (number | string)[];
}

export function parseVersionString(raw: string): ParsedVersion | null {
  const cleaned = raw.trim().replace(/^v/i, '');
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/);
  if (!match) return null;
  const prerelease = match[4]
    ? match[4].split('.').map((part) => (/^\d+$/.test(part) ? parseInt(part, 10) : part.toLowerCase()))
    : [];
  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: parseInt(match[3], 10),
    prerelease,
  };
}

/**
 * Compares two semantic versions (including CI tags like `1.0.14-build.12` vs `1.0.14-build.15`).
 * Returns > 0 if `a` is newer than `b`, < 0 if `a` is older, or 0 if equal.
 */
export function compareVersions(a: string, b: string): number {
  const pa = parseVersionString(a);
  const pb = parseVersionString(b);
  if (!pa || !pb) return a.trim() === b.trim() ? 0 : 0;

  if (pa.major !== pb.major) return pa.major > pb.major ? 1 : -1;
  if (pa.minor !== pb.minor) return pa.minor > pb.minor ? 1 : -1;
  if (pa.patch !== pb.patch) return pa.patch > pb.patch ? 1 : -1;

  // Release without prerelease is newer than prerelease (e.g. 1.0.15 > 1.0.15-build.1)
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const len = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ai = pa.prerelease[i];
    const bi = pb.prerelease[i];
    if (ai === undefined) return -1;
    if (bi === undefined) return 1;
    if (ai === bi) continue;
    const aNum = typeof ai === 'number';
    const bNum = typeof bi === 'number';
    if (aNum && bNum) return ai > bi ? 1 : -1;
    if (aNum) return -1;
    if (bNum) return 1;
    return ai > bi ? 1 : -1;
  }
  return 0;
}

export function extractSha256Digest(rawDigest: unknown): string | undefined {
  if (typeof rawDigest !== 'string') return undefined;
  const match = rawDigest.trim().match(/^sha256:([a-fA-F0-9]{64})$/);
  return match ? match[1].toLowerCase() : undefined;
}

export function pickWindowsReleaseAsset(
  rawAssets: unknown,
  preferPortable = false,
): ReleaseAssetInfo | undefined {
  if (!Array.isArray(rawAssets)) return undefined;
  const candidates: ReleaseAssetInfo[] = [];

  for (const item of rawAssets) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const name = typeof a.name === 'string' ? a.name.trim() : '';
    const downloadUrl =
      typeof a.browser_download_url === 'string' ? a.browser_download_url.trim() : '';
    const sizeBytes = typeof a.size === 'number' && Number.isFinite(a.size) ? a.size : 0;

    if (!isSafeInstallerFilename(name) || !isAllowedGithubDownloadUrl(downloadUrl)) {
      continue;
    }

    const kind: 'installer' | 'portable' = /^Cadence-Setup-/i.test(name)
      ? 'installer'
      : 'portable';

    candidates.push({
      name,
      downloadUrl,
      sizeBytes,
      sha256: extractSha256Digest(a.digest),
      kind,
    });
  }

  if (candidates.length === 0) return undefined;
  const preferred = candidates.find((c) => c.kind === (preferPortable ? 'portable' : 'installer'));
  return preferred ?? candidates[0];
}

export function parseGithubReleasePayload(
  currentVersion: string,
  repo: string,
  payload: unknown,
  preferPortable = false,
): UpdateCheckResult {
  if (!payload || typeof payload !== 'object') {
    return {
      status: 'error',
      currentVersion,
      repo,
      message: 'Received invalid response from GitHub Releases.',
    };
  }
  const obj = payload as Record<string, unknown>;
  const tagName = typeof obj.tag_name === 'string' ? obj.tag_name.trim() : '';
  const latestVersion = tagName.replace(/^v/i, '');
  const releaseName = typeof obj.name === 'string' ? obj.name.trim() : tagName;
  const releaseUrl =
    typeof obj.html_url === 'string' && isAllowedGithubReleaseUrl(obj.html_url)
      ? obj.html_url
      : `https://github.com/${repo}/releases/latest`;
  const publishedAt = typeof obj.published_at === 'string' ? obj.published_at : undefined;
  const releaseNotes = typeof obj.body === 'string' ? obj.body.slice(0, 4000) : undefined;
  const asset = pickWindowsReleaseAsset(obj.assets, preferPortable);

  if (!latestVersion || !parseVersionString(latestVersion)) {
    return {
      status: 'error',
      currentVersion,
      repo,
      releaseUrl,
      message: `Latest GitHub release tag ("${tagName || 'empty'}") is not a valid version.`,
    };
  }

  const cmp = compareVersions(latestVersion, currentVersion);
  if (cmp > 0) {
    return {
      status: 'available',
      currentVersion,
      latestVersion,
      releaseTag: tagName,
      releaseName,
      releaseUrl,
      publishedAt,
      releaseNotes,
      repo,
      asset,
    };
  }

  return {
    status: 'up-to-date',
    currentVersion,
    latestVersion,
    releaseTag: tagName,
    releaseName,
    releaseUrl,
    publishedAt,
    releaseNotes,
    repo,
    asset,
  };
}
