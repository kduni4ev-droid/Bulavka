import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Download, RefreshCw, X, CheckCircle2, ShieldAlert, ExternalLink } from 'lucide-react';
import { AppUpdater, type ReleaseInfo } from '../services/updater';

interface UpdateModalProps {
  release: ReleaseInfo | null;
  onClose: () => void;
}

export function UpdateModal({ release, onClose }: UpdateModalProps) {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [needsPermission, setNeedsPermission] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let handle: { remove: () => Promise<void> } | null = null;
    AppUpdater.addListener('downloadProgress', (data) => {
      if (data.progress >= 0) setProgress(data.progress);
    }).then((h) => {
      handle = h;
    });
    return () => {
      handle?.remove();
    };
  }, []);

  if (!release || !release.hasUpdate) return null;

  const isNativeAndroid = Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';

  const handleStartUpdate = async () => {
    setError('');
    setNeedsPermission(false);

    if (!isNativeAndroid) {
      if (release.apkUrl) {
        window.open(release.apkUrl, '_blank', 'noopener,noreferrer');
      } else {
        window.location.reload();
      }
      return;
    }

    if (!release.apkUrl) {
      setError('В этом релизе не найден APK-файл. Откройте страницу релиза на GitHub.');
      return;
    }

    try {
      setDownloading(true);
      setProgress(0);
      const res = await AppUpdater.downloadAndInstall({
        url: release.apkUrl,
        fileName: `Bulavka-v${release.latestVersion}.apk`,
      });
      if (res.status === 'permission_required') {
        setNeedsPermission(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось скачать обновление');
    } finally {
      setDownloading(false);
    }
  };

  const handleRetryInstall = async () => {
    setError('');
    try {
      const res = await AppUpdater.installCachedApk({
        fileName: `Bulavka-v${release.latestVersion}.apk`,
      });
      if (res.status === 'installing') {
        setNeedsPermission(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось запустить установщик');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#EAE4DC] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#C85A3F]/10 text-[#C85A3F] flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg text-[#1F1D1B] leading-tight">
                Доступно обновление v{release.latestVersion}
              </h2>
              <p className="text-xs text-[#6E675F]">
                Текущая версия: v{release.currentVersion}
                {release.publishedAt && ` · ${release.publishedAt}`}
              </p>
            </div>
          </div>
          {!downloading && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg text-[#9A9288] hover:text-[#1F1D1B] hover:bg-[#FAF8F5]"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] p-3 text-sm text-[#3F3A35] max-h-40 overflow-y-auto whitespace-pre-line">
          {release.releaseNotes}
        </div>

        {downloading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-medium text-[#4A453F]">
              <span className="flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#C85A3F]" />
                Скачивание обновления…
              </span>
              <span>{progress}%</span>
            </div>
            <div className="h-2 bg-[#EFEAE2] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#C85A3F] transition-all duration-150 rounded-full"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        {needsPermission && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-2">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Нужно разрешение на установку
            </div>
            <p>
              Включите переключатель «Разрешить установку из этого источника» для приложения
              «Булавка», затем вернитесь сюда и нажмите кнопку ниже.
            </p>
            <button
              onClick={handleRetryInstall}
              className="w-full py-2 rounded-lg bg-amber-600 text-white font-medium hover:bg-amber-700 transition"
            >
              Установить скачанный APK
            </button>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2 pt-1">
          {!downloading && (
            <button
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-[#DDD5C9] text-sm font-medium text-[#4A453F] hover:bg-[#FAF8F5] transition"
            >
              Позже
            </button>
          )}
          <button
            disabled={downloading}
            onClick={handleStartUpdate}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] disabled:opacity-60 transition"
          >
            {isNativeAndroid ? (
              <>
                <CheckCircle2 className="w-4 h-4" />
                {downloading ? 'Загрузка…' : 'Скачать и обновить'}
              </>
            ) : (
              <>
                <ExternalLink className="w-4 h-4" />
                Скачать APK
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
