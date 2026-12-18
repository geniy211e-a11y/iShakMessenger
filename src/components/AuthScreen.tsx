import { Eye, EyeOff, MailCheck, Moon, RefreshCw, Sun } from 'lucide-react';
import React, { useState } from 'react';
import { MAX_DISPLAY_NAME_LENGTH, ThemeMode } from '../types';
import { LogoMark } from './LogoMark';

type AuthMode = 'login' | 'register' | 'reset';

interface AuthScreenProps {
  onGoogleSignIn: () => Promise<void>;
  onEmailSignIn: (email: string, password: string) => Promise<void>;
  onEmailSignUp: (displayName: string, email: string, password: string) => Promise<void>;
  onResetPassword: (email: string) => Promise<void>;
  pendingVerificationEmail?: string | null;
  pendingRetryEmail?: string | null;
  onRetryProfileLoad?: () => Promise<void>;
  onCheckVerification?: () => Promise<void>;
  onResendVerification?: () => Promise<void>;
  onCancelVerification?: () => Promise<void>;
  loading: boolean;
  error: string;
  notice?: string;
  onClearAlerts?: () => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AuthScreen({
  onGoogleSignIn,
  onEmailSignIn,
  onEmailSignUp,
  onResetPassword,
  pendingVerificationEmail,
  pendingRetryEmail,
  onRetryProfileLoad,
  onCheckVerification,
  onResendVerification,
  onCancelVerification,
  loading,
  error,
  notice,
  onClearAlerts,
  theme,
  onToggleTheme,
}: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail) return;

    if (mode === 'reset') {
      await onResetPassword(cleanEmail);
      return;
    }

    if (mode === 'register') {
      await onEmailSignUp(displayName.trim(), cleanEmail, password);
      return;
    }

    await onEmailSignIn(cleanEmail, password);
  };

  return (
    <div className="min-h-dvh w-full overflow-y-auto flex flex-col justify-between bg-white dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 p-6">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
          className="w-9 h-9 inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>

      <div className="flex-1 flex items-center justify-center py-6">
        <div className="w-full max-w-[380px] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 sm:p-7 bg-white dark:bg-[#121215]">
          <div className="mb-6">
            <LogoMark size="lg" />
          </div>

          {pendingRetryEmail ? (
            <div>
              <h1 className="text-lg font-semibold tracking-tight mb-1.5 text-neutral-950 dark:text-neutral-50">
                Ошибка подключения
              </h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed mb-5">
                Аккаунт{' '}
                <span className="text-neutral-900 dark:text-neutral-200 font-medium break-all">
                  {pendingRetryEmail}
                </span>{' '}
                подтверждён, но не удалось загрузить чаты.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 text-xs text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onRetryProfileLoad?.()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>{loading ? 'Подключаемся...' : 'Повторить'}</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onCancelVerification?.()}
                  className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                >
                  Выйти из аккаунта
                </button>
              </div>
            </div>
          ) : pendingVerificationEmail ? (
            <div>
              <div className="w-10 h-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#18181B] flex items-center justify-center mb-4">
                <MailCheck className="w-5 h-5 text-neutral-900 dark:text-neutral-100" />
              </div>

              <h1 className="text-lg font-semibold tracking-tight mb-1.5 text-neutral-950 dark:text-neutral-50">
                Подтвердите email
              </h1>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed mb-5">
                Мы отправили ссылку для подтверждения на{' '}
                <span className="text-neutral-900 dark:text-neutral-200 font-medium break-all">
                  {pendingVerificationEmail}
                </span>
                . Перейдите по ней и нажмите кнопку ниже.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 text-xs text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div className="mb-4 px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-xs text-neutral-700 dark:text-neutral-300">
                  {notice}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onCheckVerification?.()}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-sm font-medium hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>{loading ? 'Проверяем...' : 'Я подтвердил, войти'}</span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onResendVerification?.()}
                  className="w-full px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Отправить письмо ещё раз
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => void onCancelVerification?.()}
                  className="w-full py-2 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 transition-colors cursor-pointer"
                >
                  Выйти и выбрать другой способ
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 p-1 bg-neutral-100 dark:bg-[#18181B] rounded-xl mb-5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAlerts?.();
                    setMode('login');
                  }}
                  className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    mode === 'login' || mode === 'reset'
                      ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-neutral-50'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-neutral-200'
                  }`}
                >
                  Вход
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAlerts?.();
                    setMode('register');
                  }}
                  className={`py-2 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-neutral-50'
                      : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-neutral-200'
                  }`}
                >
                  Регистрация
                </button>
              </div>

              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3 py-2.5 rounded-xl border border-neutral-300 dark:border-neutral-700 bg-neutral-100 dark:bg-neutral-900 text-xs text-red-600 dark:text-red-400"
                >
                  {error}
                </div>
              )}

              {notice && (
                <div className="mb-4 px-3 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 text-xs text-neutral-700 dark:text-neutral-300">
                  {notice}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
                {mode === 'register' && (
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
                    >
                      Имя
                    </label>
                    <input
                      id="auth-name"
                      type="text"
                      required
                      maxLength={MAX_DISPLAY_NAME_LENGTH}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Как вас называть"
                      autoComplete="name"
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1"
                  >
                    Email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    autoComplete="email"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
                  />
                </div>

                {mode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="auth-password"
                        className="block text-xs font-medium text-neutral-600 dark:text-neutral-400"
                      >
                        Пароль
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => setMode('reset')}
                          className="text-xs text-neutral-500 hover:text-neutral-950 dark:hover:text-neutral-200 cursor-pointer"
                        >
                          Забыли пароль?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Минимум 6 символов"
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        className="w-full pl-3.5 pr-10 py-2.5 text-sm rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#0C0C0E] text-neutral-950 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:border-neutral-950 dark:focus:border-neutral-400"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-neutral-400 hover:text-neutral-800 dark:hover:text-neutral-200 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full px-4 py-2.5 rounded-xl bg-neutral-950 text-white dark:bg-white dark:text-neutral-950 text-sm font-medium hover:opacity-90 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer"
                >
                  {loading
                    ? 'Подождите...'
                    : mode === 'register'
                      ? 'Создать аккаунт'
                      : mode === 'reset'
                        ? 'Сбросить пароль'
                        : 'Войти'}
                </button>

                {mode === 'reset' && (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="w-full py-1.5 text-xs text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-200 cursor-pointer"
                  >
                    Вернуться ко входу
                  </button>
                )}
              </form>

              <div className="my-4 flex items-center gap-3">
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
                <span className="text-[11px] text-neutral-400">или</span>
                <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
              </div>

              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                disabled={loading}
                className="w-full flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm font-medium hover:bg-neutral-100 dark:hover:bg-neutral-900 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
              >
                <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81"
                  />
                </svg>
                <span>Продолжить через Google</span>
              </button>
            </>
          )}
        </div>
      </div>

      <div className="text-center text-xs text-neutral-400 dark:text-neutral-600">
        iShak Messenger
      </div>
    </div>
  );
}
