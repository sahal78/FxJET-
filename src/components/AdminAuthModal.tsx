import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';

interface AdminAuthModalProps {
  open: boolean;
  configured: boolean;
  onSuccess: (token: string) => void;
  onClose: () => void;
}

export function AdminAuthModal({
  open,
  configured,
  onSuccess,
  onClose,
}: AdminAuthModalProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!configured) {
      if (password.trim().length < 6) {
        setError('Choisissez un mot de passe d’au moins 6 caractères.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = configured ? '/api/admin/login' : '/api/admin/setup';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const payload = (await response.json()) as {
        token?: string;
        error?: string;
      };

      if (!response.ok || !payload.token) {
        throw new Error(payload.error || 'Authentification refusée.');
      }

      setPassword('');
      setConfirmPassword('');
      onSuccess(payload.token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de vérifier votre accès propriétaire.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Accès propriétaire"
    >
      <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#121218] p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
              {configured ? (
                <Lock className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              )}
            </span>
            <div>
              <h2 className="text-base font-bold text-white">
                {configured
                  ? 'Accès propriétaire'
                  : 'Protéger votre site FXJET'}
              </h2>
              <p className="text-xs text-slate-400">
                {configured
                  ? 'Entrez votre mot de passe pour modifier le site.'
                  : 'Définissez votre mot de passe administrateur unique.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3">
          <div>
            <label
              htmlFor="owner-password"
              className="mb-1 block text-xs font-semibold text-slate-300"
            >
              {configured ? 'Mot de passe' : 'Nouveau mot de passe (min. 6 caractères)'}
            </label>
            <input
              id="owner-password"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
            />
          </div>

          {!configured && (
            <div>
              <label
                htmlFor="owner-password-confirm"
                className="mb-1 block text-xs font-semibold text-slate-300"
              >
                Confirmer le mot de passe
              </label>
              <input
                id="owner-password-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
            >
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 whitespace-nowrap rounded-full bg-amber-400 px-4 py-2.5 text-sm font-bold text-black transition hover:bg-amber-300 disabled:opacity-60"
          >
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>
              {loading
                ? 'Vérification...'
                : configured
                  ? 'Déverrouiller les modifications'
                  : 'Activer mon accès unique'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
