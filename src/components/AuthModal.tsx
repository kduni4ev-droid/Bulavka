import { useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  CloudOff,
  LogIn,
  LogOut,
  UserPlus,
  X,
  Download,
  Upload,
  CheckCircle2,
  RefreshCw,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { isFirebaseConfigured, YANDEX_CLIENT_ID } from '../config/firebaseConfig';
import {
  loginWithEmail,
  loginWithYandexProfile,
  logoutAccount,
  registerWithEmail,
} from '../services/firebase';
import { AppUpdater } from '../services/updater';

interface AuthModalProps {
  user: User | null;
  syncStatus: 'idle' | 'syncing' | 'synced' | 'error';
  onClose: () => void;
  onForceSync: () => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
}

export function AuthModal({
  user,
  syncStatus,
  onClose,
  onForceSync,
  onExportBackup,
  onImportBackup,
}: AuthModalProps) {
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
        setInfo('Вход выполнен! Ваши данные загружаются из облака.');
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
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-[#EAE4DC] rounded-2xl max-w-md w-full p-5 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#4B6B58]/10 text-[#4B6B58] flex items-center justify-center">
              {user ? <Cloud className="w-5 h-5" /> : <CloudOff className="w-5 h-5 text-[#6E675F]" />}
            </div>
            <div>
              <h2 className="font-bold text-lg text-[#1F1D1B]">Аккаунт и Синхронизация</h2>
              <p className="text-xs text-[#6E675F]">
                Сохранение склада, машинок, мерок и проектов в облаке
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#9A9288] hover:text-[#1F1D1B] hover:bg-[#FAF8F5]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cloud Auth Section */}
        {!configured ? (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 space-y-1.5">
            <div className="font-bold">Облако Firebase готово к подключению</div>
            <p>
              Чтобы включить вход по Email и автосинхронизацию при переустановке, создайте бесплатный проект в Firebase (Auth + Firestore) и вставьте ключи в{' '}
              <code className="bg-white/80 px-1 rounded">src/config/firebaseConfig.ts</code>.
            </p>
            <p className="text-amber-800">
              А пока вы уже можете делать резервную копию данных в файл ниже.
            </p>
          </div>
        ) : user ? (
          <div className="rounded-xl bg-[#4B6B58]/8 border border-[#4B6B58]/25 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs text-[#4B6B58] font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Вы вошли в аккаунт
                </div>
                <div className="font-bold text-sm text-[#1F1D1B] mt-0.5">{user.email}</div>
              </div>
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-white border border-[#EAE4DC] text-[#4B6B58] font-medium">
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
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#4B6B58] text-white text-xs font-medium hover:bg-[#3C5848] transition"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                Синхронизировать
              </button>
              <button
                onClick={() => logoutAccount()}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#DDD5C9] text-xs font-medium text-[#4A453F] hover:text-rose-600 transition"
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
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            />
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Пароль (минимум 6 символов)"
              className="w-full rounded-xl border border-[#DDD5C9] bg-[#FAF8F5] px-3 py-2 text-sm focus:outline-none focus:border-[#C85A3F]"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-[#C85A3F] text-white text-sm font-medium hover:bg-[#B24D34] disabled:opacity-60 transition"
            >
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {loading ? 'Подождите…' : mode === 'login' ? 'Войти в облако' : 'Создать аккаунт'}
            </button>

            <button
              type="button"
              disabled={loading}
              onClick={async () => {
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
              }}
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

        {/* Offline Backup / Restore */}
        <div className="pt-3 border-t border-[#F0EAE2] space-y-2">
          <div className="text-xs font-semibold text-[#6E675F]">
            Локальная резервная копия (JSON)
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-xs font-medium text-[#1F1D1B] hover:border-[#C85A3F] transition"
            >
              <Download className="w-3.5 h-3.5" />
              Скачать бэкап
            </button>
            <label className="inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#EAE4DC] text-xs font-medium text-[#1F1D1B] hover:border-[#C85A3F] cursor-pointer transition">
              <Upload className="w-3.5 h-3.5" />
              Восстановить
              <input type="file" accept="application/json" onChange={handleImportFile} className="hidden" />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}
