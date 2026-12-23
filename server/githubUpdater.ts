import {
  DEFAULT_UPDATE_REPO,
  compareVersions,
  isAllowedGithubDownloadUrl,
  isSafeInstallerFilename,
  isValidGithubRepo,
  parseGithubReleasePayload,
  parseVersionString,
  type UpdateCheckResult,
} from '../src/utils/updateLogic';

/**
 * Fallback used when api.github.com unauthenticated rate limit is reached:
 * Reads the `/releases/latest` redirect tag + `latest.yml` uploaded by CI (zero API quota).
 */
async function checkViaGithubLatestRedirect(
  repo: string,
  currentVersion: string,
): Promise<UpdateCheckResult | null> {
  try {
    const redirectResp = await fetch(`https://github.com/${repo}/releases/latest`, {
      method: 'HEAD',
      redirect: 'manual',
      headers: { 'User-Agent': `Cadence-Desktop/${currentVersion}` },
      signal: AbortSignal.timeout(8000),
    });

    if (redirectResp.status === 404) {
      return {
        status: 'no-releases',
        currentVersion,
        repo,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: 'No published GitHub release found (or repository is private).',
      };
    }

    const location = redirectResp.headers.get('location') || '';
    const tagMatch = location.match(/\/releases\/tag\/([^/?#]+)/i);
    if (!tagMatch) return null;

    const releaseTag = decodeURIComponent(tagMatch[1]);
    const latestVersion = releaseTag.replace(/^v/i, '');
    if (!parseVersionString(latestVersion)) return null;

    let assetName = '';
    try {
      const ymlResp = await fetch(
        `https://github.com/${repo}/releases/download/${encodeURIComponent(releaseTag)}/latest.yml`,
        {
          headers: { 'User-Agent': `Cadence-Desktop/${currentVersion}` },
          signal: AbortSignal.timeout(8000),
        },
      );
      if (ymlResp.ok) {
        const ymlText = await ymlResp.text();
        const pathMatch = ymlText.match(/^path:\s*['"]?([^\r\n'"]+)['"]?\s*$/m);
        if (pathMatch && isSafeInstallerFilename(pathMatch[1].trim())) {
          assetName = pathMatch[1].trim();
        }
      }
    } catch {
      // Proceed with tag link even if latest.yml is missing
    }

    const downloadUrl = assetName
      ? `https://github.com/${repo}/releases/download/${encodeURIComponent(releaseTag)}/${encodeURIComponent(assetName)}`
      : '';
    const asset =
      assetName && isAllowedGithubDownloadUrl(downloadUrl)
        ? {
            name: assetName,
            downloadUrl,
            sizeBytes: 0,
            kind: /^Cadence-Setup-/i.test(assetName) ? ('installer' as const) : ('portable' as const),
          }
        : undefined;

    const cmp = compareVersions(latestVersion, currentVersion);
    return {
      status: cmp > 0 ? 'available' : 'up-to-date',
      currentVersion,
      latestVersion,
      releaseTag,
      releaseName: `Cadence ${releaseTag}`,
      releaseUrl: `https://github.com/${repo}/releases/tag/${encodeURIComponent(releaseTag)}`,
      repo,
      asset,
    };
  } catch {
    return null;
  }
}

/**
 * Fetches the latest GitHub Release for `owner/repo` and compares it against `currentVersion`.
 * Shared by both the embedded Express server (`/api/updates/check`) and Electron main process.
 */
export async function checkGithubReleaseUpdate(options: {
  repo?: string;
  currentVersion: string;
  preferPortable?: boolean;
}): Promise<UpdateCheckResult> {
  const repo = (options.repo || DEFAULT_UPDATE_REPO).trim();
  const currentVersion = (options.currentVersion || '1.0.14').trim();

  if (!isValidGithubRepo(repo)) {
    return {
      status: 'error',
      currentVersion,
      repo,
      message: 'GitHub repository must be in the format owner/repo.',
    };
  }

  const url = `https://api.github.com/repos/${repo}/releases/latest`;
  try {
    const resp = await fetch(url, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Cadence-Desktop/${currentVersion}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (resp.status === 404) {
      return {
        status: 'no-releases',
        currentVersion,
        repo,
        releaseUrl: `https://github.com/${repo}/releases`,
        message: 'No published GitHub release found (or repository is private).',
      };
    }

    if (resp.status === 403 && resp.headers.get('x-ratelimit-remaining') === '0') {
      const fallback = await checkViaGithubLatestRedirect(repo, currentVersion);
      if (fallback) return fallback;
      return {
        status: 'error',
        currentVersion,
        repo,
        message: 'GitHub API rate limit reached. Try checking again in a few minutes.',
      };
    }

    if (!resp.ok) {
      const fallback = await checkViaGithubLatestRedirect(repo, currentVersion);
      if (fallback) return fallback;
      return {
        status: 'error',
        currentVersion,
        repo,
        message: `GitHub Releases returned HTTP ${resp.status}.`,
      };
    }

    const payload = await resp.json();
    return parseGithubReleasePayload(currentVersion, repo, payload, options.preferPortable);
  } catch (err) {
    const fallback = await checkViaGithubLatestRedirect(repo, currentVersion);
    if (fallback) return fallback;
    return {
      status: 'error',
      currentVersion,
      repo,
      message: err instanceof Error ? err.message : 'Unable to reach GitHub Releases.',
    };
  }
}
