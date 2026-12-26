import { useState } from 'react';
import type { User } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import {
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  UserPlus,
  Download,
  Upload,
  CheckCircle2,
  RefreshCw,
  Ruler,
  Info,
} from 'lucide-react';
import { isFirebaseConfigured, YANDEX_CLIENT_ID } from '../config/firebaseConfig';
import {
  loginWithEmail,
  loginWithYandexProfile,
  logoutAccount,
  registerWithEmail,
} from '../services/firebase';
import { AppUpdater, type ReleaseInfo } from '../services/updater';
import type { UserMeasurements } from '../types';

interface SettingsViewProps {
  user: User | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onForceSync: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  measurements: UserMeasurements;
  setMeasurements: React.Dispatch<React.SetStateAction<UserMeasurements>>;
  appVersion: string;
  updateInfo: ReleaseInfo | null;
  checkingUpdate: boolean;
  updateToast: string;
  onCheckUpdates: () => Promise<void>;
}

export function SettingsView({
  user,
  syncStatus,
  onForceSync,
  onExportBackup,
  onImportBackup,
  measurements,
  setMeasurements,
  appVersion,
  updateInfo,
  checkingUpdate,
  updateToast,
  onCheckUpdates,
}: SettingsViewProps) {
  const configured = isFirebaseConfigured();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        setInfo('Вход выполнен! Ваши данные загружены из облака.');
      } else {
        await registerWithEmail(email, password);
        setInfo('Аккаунт создан! Данные синхронизируются с облаком.');
      }
      setEmail('');
      setPassword('');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка авторизации';
      if (msg.includes('invalid-credential') || msg.includes('wrong-password')) {
        setError('Неверный email или пароль');
      } else if (msg.includes('email-already-in-use')) {
        setError('Этот email уже зарегистрирован — попробуйте «Войти»');
      } else if (msg.includes('weak-password')) {
        setError('Пароль должен быть не короче 6 символов');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleYandexLogin = async () => {
    setError('');
    setInfo('');
    if (!YANDEX_CLIENT_ID) {
      setError('Не настроен Yandex ClientID');
      return;
    }
    if (!Capacitor.isNativePlatform()) {
      const redirectUri = encodeURIComponent(window.location.origin);
      window.location.href = `https://oauth.yandex.ru/authorize?response_type=token&client_id=${YANDEX_CLIENT_ID}&redirect_uri=${redirectUri}`;
      return;
    }
    try {
      setLoading(true);
      const profile = await AppUpdater.loginWithYandex({ clientId: YANDEX_CLIENT_ID });
      await loginWithYandexProfile(profile.email, profile.id);
      setInfo(`Вы вошли через Яндекс (${profile.displayName || profile.email})!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось войти через Яндекс';
      if (msg.includes('email-already-in-use')) {
        setError('Этот email уже зарегистрирован через пароль — войдите по Email и паролю выше.');
      } else {
        setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      onImportBackup(text);
      setInfo('Резервная копия успешно восстановлена!');
      setError('');
    } catch {
      setError('Не удалось прочитать файл резервной копии.');
    }
  };

  return (
    <div className="space-y-5 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1F1D1B]">Настройки и Аккаунт</h1>
        <p className="text-sm text-[#6E675F]">
          Вход в облако, ваши мерки, резервное копирование и обновления приложения
        </p>
      </div>

      {/* 1. Account & Cloud Sync */}
      <section className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#4B6B58]/10 text-[#4B6B58] flex items-center justify-center shrink-0">
            {user ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5 text-[#6E675F]" />}
          </div>
          <div>
            <h2 className="font-bold text-base text-[#1F1D1B]">Аккаунт и облачная синхронизация</h2>
            <p className="text-xs text-[#6E675F]">
              Сохраняет склад тканей, машинки, мерки и проекты — при переустановке всё восстановится
            </p>
          </div>
        </div>

        {!configured ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950">
            Firebase ещё не настроен.
          </div>
        ) : user ? (
          <div className="rounded-xl bg-[#4B6B58]/8 border border-[#4B6B58]/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs text-[#4B6B58] font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Вы вошли в аккаунт
                </div>
                <div className="font-bold text-sm text-[#1F1D1B] mt-0.5 truncate">{user.email}</div>
              </div>
              <span className="shrink-0 text-[11px] px-2.5 py-0.5 rounded-full bg-white border border-[#EAE4DC] text-[#4B6B58] font-medium">
                {syncStatus === 'syncing'
                  ? 'Синхронизация…'
                  : syncStatus === 'error'
                    ? 'Ошибка сети'
                    : 'В облаке'}
              </span>
            </div>

            <div className="flex gap-2">
              <button
                onClick={onForceSync}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#4B6B58] text-white text-xs font-medium hover:bg-[#3C5848] transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Синхронизировать
              </button>
              <button
                onClick={() => logoutAccount()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white border border-[#DDD5C9] text-xs font-medium text-[#4A453F] hover:text-rose-600 transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                Выйти
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex gap-1 bg-[#EFEAE2] p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setMode('login')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition ${
                  mode === 'login' ? 'bg-white text-[#1F1D1B] shadow-2xs' : 'text-[#6E675F]'
                }`}
              >
                Войти
              </button>
              <button
                type="button"
                onClick={() => setMode('register')}
                className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition ${
                  mode === 'register' ? 'bg-white text-[#1F1D1B] shadow-2xs' : 'text-[#6E675F]'
                }`}
              >
                Регистрация
              </button>
            </div>

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Ваш Email"
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2.5 text-sm focus:outline-none focus:border-[#C85A3F]"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Пароль (минимум 6 символов)"
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2.5 text-sm focus:outline-none focus:border-[#C85A3F]"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] disabled:opacity-60 transition"
            >
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {loading ? 'Подождите…' : mode === 'login' ? 'Войти по Email' : 'Создать аккаунт'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={handleYandexLogin}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#FC3F1D] text-white text-sm font-semibold hover:bg-[#E23516] disabled:opacity-60 transition"
            >
              <span className="w-5 h-5 rounded-full bg-white text-[#FC3F1D] font-extrabold text-xs flex items-center justify-center">
                Я
              </span>
              Войти через Яндекс
            </button>
          </form>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-800">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-xl bg-[#4B6B58]/10 border border-[#4B6B58]/30 p-2.5 text-xs text-[#2E4839]">
            {info}
          </div>
        )}
      </section>

      {/* 2. Measurements */}
      <section className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Ruler className="w-4 h-4 text-[#C85A3F]" />
          <h2 className="font-bold text-base text-[#1F1D1B]">Мои мерки</h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#6E675F] mb-1">Рост (см)</label>
            <input
              type="number"
              min="120"
              max="210"
              value={measurements.heightCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, heightCm: parseInt(e.target.value, 10) || 168 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6E675F] mb-1">ОГ — Грудь</label>
            <input
              type="number"
              min="65"
              max="150"
              value={measurements.bustCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, bustCm: parseInt(e.target.value, 10) || 88 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6E675F] mb-1">ОТ — Талия</label>
            <input
              type="number"
              min="50"
              max="140"
              value={measurements.waistCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, waistCm: parseInt(e.target.value, 10) || 70 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#6E675F] mb-1">ОБ — Бёдра</label>
            <input
              type="number"
              min="70"
              max="160"
              value={measurements.hipsCm}
              onChange={(e) =>
                setMeasurements((m) => ({ ...m, hipsCm: parseInt(e.target.value, 10) || 96 }))
              }
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm font-semibold"
            />
          </div>
        </div>
      </section>

      {/* 3. Backup & Updates */}
      <section className="bg-white border border-[#EAE4DC] rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="space-y-2">
          <div className="text-sm font-bold text-[#1F1D1B]">Резервная копия на устройство</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-xs font-medium text-[#1F1D1B] hover:border-[#C85A3F] transition"
            >
              <Download className="w-4 h-4" />
              Скачать бэкап
            </button>
            <label className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-xs font-medium text-[#1F1D1B] hover:border-[#C85A3F] cursor-pointer transition">
              <Upload className="w-4 h-4" />
              Восстановить
              <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </label>
          </div>
        </div>

        <div className="pt-3 border-t border-[#F0EAE2] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold text-[#1F1D1B]">
              <Info className="w-4 h-4 text-[#C85A3F]" />
              Версия приложения: v{appVersion}
            </div>
            {updateInfo?.hasUpdate && (
              <span className="px-2 py-0.5 rounded-full bg-[#C85A3F] text-white text-xs font-semibold">
                Доступна v{updateInfo.latestVersion}
              </span>
            )}
          </div>
          <button
            onClick={onCheckUpdates}
            disabled={checkingUpdate}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#1F1D1B] text-white text-xs sm:text-sm font-medium hover:bg-[#36322F] disabled:opacity-60 transition"
          >
            <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
            {checkingUpdate ? 'Проверяю обновления…' : 'Проверить обновления'}
          </button>
          {updateToast && (
            <div className="text-xs text-[#4B6B58] font-medium text-center">{updateToast}</div>
          )}
        </div>
      </section>
    </div>
  );
}
