import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export const GITHUB_OWNER = 'kduni4ev-droid';
export const GITHUB_REPO = 'Bulavka';
export const WEB_APP_VERSION = '0.1.0';

interface AppUpdaterPluginInterface {
  getVersion(): Promise<{ versionName: string; versionCode: number }>;
  downloadAndInstall(options: {
    url: string;
    fileName?: string;
  }): Promise<{ status: 'installing' | 'permission_required' }>;
  installCachedApk(options?: {
    fileName?: string;
  }): Promise<{ status: 'installing' | 'permission_required' }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: {
      progress: number;
      downloadedBytes?: number;
      totalBytes?: number;
    }) => void
  ): Promise<PluginListenerHandle>;
}

export const AppUpdater = registerPlugin<AppUpdaterPluginInterface>('AppUpdater');

export interface ReleaseInfo {
  latestVersion: string;
  currentVersion: string;
  hasUpdate: boolean;
  releaseUrl: string;
  apkUrl: string | null;
  releaseNotes: string;
  publishedAt: string;
}

function normalizeVersion(v: string): number[] {
  return v
    .replace(/^v/i, '')
    .split('-')[0]
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = normalizeVersion(latest);
  const b = normalizeVersion(current);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return false;
}

export async function getCurrentAppVersion(): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    try {
      const info = await AppUpdater.getVersion();
      if (info?.versionName) return info.versionName;
    } catch {
      // Fallback to web constant
    }
  }
  return WEB_APP_VERSION;
}

export async function checkForUpdates(): Promise<ReleaseInfo> {
  const currentVersion = await getCurrentAppVersion();
  const apiUrl = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`;

  const response = await fetch(apiUrl, {
    headers: { Accept: 'application/vnd.github+json' },
    cache: 'no-store',
  });

  if (response.status === 404) {
    return {
      latestVersion: currentVersion,
      currentVersion,
      hasUpdate: false,
      releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
      apkUrl: null,
      releaseNotes: '',
      publishedAt: '',
    };
  }

  if (!response.ok) {
    throw new Error(`GitHub API вернул статус ${response.status}`);
  }

  const data = (await response.json()) as {
    tag_name?: string;
    html_url?: string;
    body?: string;
    published_at?: string;
    assets?: { name: string; browser_download_url: string }[];
  };

  const latestVersion = (data.tag_name || currentVersion).replace(/^v/i, '');
  const apkAsset = data.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));

  return {
    latestVersion,
    currentVersion,
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    releaseUrl: data.html_url || `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases`,
    apkUrl: apkAsset?.browser_download_url || null,
    releaseNotes: data.body || 'Исправления и улучшения приложения Булавка.',
    publishedAt: data.published_at ? data.published_at.slice(0, 10) : '',
  };
}
