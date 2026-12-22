import React from 'react';
import { Cloud, FileSpreadsheet, ShieldCheck, Smartphone } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { APP_VERSION } from '../utils/calculations';

interface LoginScreenProps {
  onLogin: () => void;
  authError: string | null;
  loading?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, authError, loading }) => {
  return (
    <div className="min-h-dvh bg-app text-slate-100 flex flex-col items-center justify-center pt-safe pb-safe px-safe relative overflow-hidden">
      {/* Subtle radial atmosphere */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 0%, rgba(37, 99, 235, 0.14) 0%, rgba(11, 15, 26, 0) 55%)',
        }}
      />

      <div className="relative z-10 w-full max-w-md px-5 py-10">
        {/* Brand mark */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="mb-5 rounded-[28px] p-3 bg-surface border border-line shadow-2xl shadow-blue-950/40">
            <BrandLogo size={84} />
          </div>
          <h1 className="font-display text-4xl font-extrabold tracking-tight text-white text-balance">
            h<span className="text-blue-500">Tracker</span>
          </h1>
          <p className="mt-2 text-sm text-slate-400 max-w-xs text-balance">
            Gestione professionale di ore lavorative, straordinari, trasferte, ferie e pagamenti in cloud.
          </p>
        </div>

        {/* Main login surface */}
        <div className="rounded-3xl bg-surface border border-line p-6 sm:p-8 shadow-2xl">
          <div className="space-y-4 mb-7">
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-blue-400">
                <Cloud className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Multi-dispositivo & Cloud Firebase</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Sincronizzazione istantanea e sicura su smartphone e desktop con il tuo account Google.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <FileSpreadsheet className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Migrazione da Google Sheets</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Importa il CSV della vecchia versione senza perdere dati né creare duplicati.
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-400">
                <Smartphone className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Installabile su Schermata Home</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  Esperienza nativa PWA per iOS e Android, sempre pronta anche offline.
                </div>
              </div>
            </div>
          </div>

          {authError && (
            <div className="mb-4 rounded-xl bg-red-500/10 border border-red-500/30 px-4 py-3 text-xs text-red-300 leading-relaxed">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={onLogin}
            disabled={loading}
            className="w-full min-h-[48px] flex items-center justify-center gap-3 rounded-xl bg-white hover:bg-slate-100 active:scale-[0.99] text-slate-900 font-semibold text-sm px-5 py-3 shadow-lg transition-all cursor-pointer disabled:opacity-60"
          >
            <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
              />
              <path
                fill="#34A853"
                d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96h-3.98v3.09C3.515 21.3 7.565 24 12.255 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.525 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62h-3.98a11.86 11.86 0 000 10.76l3.98-3.09z"
              />
              <path
                fill="#EA4335"
                d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0c-4.69 0-8.74 2.7-10.71 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
              />
            </svg>
            <span>{loading ? 'Accesso in corso…' : 'Accedi con Google'}</span>
          </button>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <span>Dati privati isolati per account su Firestore</span>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <PWAInstallButton variant="compact" />
          <div className="text-[11px] text-slate-500 font-medium">
            hTracker {APP_VERSION} · AP Studios
          </div>
        </div>
      </div>
    </div>
  );
};
