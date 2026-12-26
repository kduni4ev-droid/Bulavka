import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';

export const GITHUB_OWNER = 'kduni4ev-droid';
export const GITHUB_REPO = 'Bulavka';
export const WEB_APP_VERSION = '1.2.0';

const RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/releases`;
const JSDELIVR_BASE = `https://cdn.jsdelivr.net/gh/${GITHUB_OWNER}/${GITHUB_REPO}@main/releases`;

export async function fetchWithMirror(path: string): Promise<Response> {
  const ts = Date.now();
  try {
    const res = await fetch(`${RAW_BASE}/${path}?t=${ts}`, { cache: 'no-store' });
    if (res.ok || res.status === 404) return res;
  } catch {
    // Fallback to jsDelivr CDN mirror
  }
  return fetch(`${JSDELIVR_BASE}/${path}?t=${ts}`, { cache: 'no-store' });
}

interface AppUpdaterPluginInterface {
  getVersion(): Promise<{ versionName: string; versionCode: number }>;
  loginWithYandex(options: {
    clientId: string;
  }): Promise<{ id: string; email: string; displayName: string }>;
  openAndDownloadPdf(options: {
    url: string;
  }): Promise<{ base64: string; fileName: string }>;
  saveAndOpenPdf(options: {
    base64: string;
    fileName?: string;
  }): Promise<{ status: string }>;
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
  const response = await fetchWithMirror('version.json');

  if (response.status === 404) {
    return {
      latestVersion: currentVersion,
      currentVersion,
      hasUpdate: false,
      releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}`,
      apkUrl: `${RAW_BASE}/Bulavka.apk`,
      releaseNotes: '',
      publishedAt: '',
    };
  }

  if (!response.ok) {
    throw new Error(`Ошибка проверки обновлений (HTTP ${response.status})`);
  }

  const data = (await response.json()) as {
    version?: string;
    apkUrl?: string;
    notes?: string;
    publishedAt?: string;
  };

  const latestVersion = (data.version || currentVersion).replace(/^v/i, '');
  const apkUrl = data.apkUrl || `${RAW_BASE}/Bulavka.apk`;

  return {
    latestVersion,
    currentVersion,
    hasUpdate: isNewerVersion(latestVersion, currentVersion),
    releaseUrl: `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/blob/main/releases/Bulavka.apk`,
    apkUrl,
    releaseNotes: data.notes || 'Обновление приложения Булавка.',
    publishedAt: data.publishedAt || '',
  };
}
