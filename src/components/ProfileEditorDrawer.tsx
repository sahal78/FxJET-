import { ArrowDown, ArrowUp, Check, Copy, Plus, RotateCcw, ShieldCheck, Trash2, Upload, X } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import {
  DEFAULT_PROFILE,
  type FaqItem,
  type LinkPageData,
  type PageItem,
  type ReviewItem,
  type SubscriptionPlan,
} from '../data/defaultProfile';

interface ProfileEditorDrawerProps {
  open: boolean;
  data: LinkPageData;
  adminToken: string;
  saspayConfigured?: boolean;
  saveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  saveError?: string | null;
  onChange: (next: LinkPageData) => void;
  onReset: () => void;
  onClose: () => void;
}

type EditorTab = 'profil' | 'abonnements' | 'liens' | 'avis' | 'faq';

export function ProfileEditorDrawer({
  open,
  data,
  adminToken,
  saspayConfigured = false,
  saveStatus = 'idle',
  saveError = null,
  onChange,
  onReset,
  onClose,
}: ProfileEditorDrawerProps) {
  const [tab, setTab] = useState<EditorTab>('profil');
  const [saspayCheckLoading, setSaspayCheckLoading] = useState(false);
  const [saspayCheckResult, setSaspayCheckResult] = useState<{
    apiKeyConfigured: boolean;
    mode: 'test' | 'live' | null;
    webhookConfigured: boolean;
    appUrlConfigured: boolean;
    countriesOk: boolean;
    countriesCount: number;
    ratesOk: boolean;
    networksCount: number;
    ratesError: string | null;
  } | null>(null);
  const [webhookCopyState, setWebhookCopyState] = useState<
    'idle' | 'copied' | 'selected'
  >('idle');
  const webhookInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/webhooks/saspay`
      : '/api/webhooks/saspay';

  const handleCopyWebhook = async () => {
    const url = webhookUrl;
    if (webhookInputRef.current) {
      webhookInputRef.current.focus();
      webhookInputRef.current.select();
      webhookInputRef.current.setSelectionRange(0, url.length);
    }

    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    setWebhookCopyState(copied ? 'copied' : 'selected');
    window.setTimeout(() => setWebhookCopyState('idle'), 3000);
  };

  const handleCheckSasPay = async () => {
    if (saspayCheckLoading) return;
    setSaspayCheckLoading(true);
    try {
      const res = await fetch('/api/admin/saspay/check', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (res.ok) {
        const json = await res.json();
        setSaspayCheckResult(json);
      }
    } catch {
      // Ignore network failure
    } finally {
      setSaspayCheckLoading(false);
    }
  };

  const handleAvatarUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChange({ ...data, avatar: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleItemImageUpload = (
    id: string,
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateItem(id, { image: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const updateItem = (id: string, patch: Partial<PageItem>) => {
    onChange({
      ...data,
      items: data.items.map((item) =>
        item.id === id ? ({ ...item, ...patch } as PageItem) : item
      ),
    });
  };

  const removeItem = (id: string) => {
    onChange({
      ...data,
      items: data.items.filter((item) => item.id !== id),
    });
  };

  const addItem = (kind: PageItem['kind']) => {
    const id = crypto.randomUUID();
    if (kind === 'title') {
      onChange({
        ...data,
        items: [...data.items, { id, kind: 'title', title: 'Nouvelle section' }],
      });
    } else if (kind === 'formation') {
      onChange({
        ...data,
        items: [
          ...data.items,
          {
            id,
            kind: 'formation',
            title: 'Nouvelle formation',
            subtitle: '',
            url: '',
            accessUrl: '',
            accessMessage: '',
            image: DEFAULT_PROFILE.items.find((i) => i.kind === 'formation')?.image,
            price: 25000,
            currency: 'FCFA',
            cta: "Je m'inscris",
            promoOn: false,
          },
        ],
      });
    } else {
      onChange({
        ...data,
        items: [
          ...data.items,
          {
            id,
            kind: 'link',
            title: 'Nouveau lien',
            subtitle: 'Description courte',
            url: 'https://',
          },
        ],
      });
    }
  };

  const updateReview = (index: number, patch: Partial<ReviewItem>) => {
    const next = [...data.reviews];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, reviews: next });
  };

  const addReview = () => {
    onChange({
      ...data,
      reviews: [
        ...data.reviews,
        { author: 'Nouveau client', text: 'Excellente expérience et résultats concrets.' },
      ],
    });
  };

  const removeReview = (index: number) => {
    onChange({
      ...data,
      reviews: data.reviews.filter((_, idx) => idx !== index),
    });
  };

  const updateFaq = (index: number, patch: Partial<FaqItem>) => {
    const next = [...data.faq];
    next[index] = { ...next[index], ...patch };
    onChange({ ...data, faq: next });
  };

  const addFaq = () => {
    onChange({
      ...data,
      faq: [
        ...data.faq,
        { q: 'Nouvelle question ?', a: 'Réponse détaillée ici.' },
      ],
    });
  };

  const removeFaq = (index: number) => {
    onChange({
      ...data,
      faq: data.faq.filter((_, idx) => idx !== index),
    });
  };

  const plans = data.plans ?? [];

  const updatePlan = (id: string, patch: Partial<SubscriptionPlan>) => {
    onChange({
      ...data,
      plans: plans.map((plan) => (plan.id === id ? { ...plan, ...patch } : plan)),
    });
  };

  const addPlan = () => {
    onChange({
      ...data,
      plans: [
        ...plans,
        {
          id: crypto.randomUUID(),
          duration: '1 mois',
          price: 5500,
          currency: 'FCFA',
          subtitle: 'Accès complet IA & tracés',
          cta: "S'abonner",
        },
      ],
    });
  };

  const removePlan = (id: string) => {
    onChange({
      ...data,
      plans: plans.filter((plan) => plan.id !== id),
    });
  };

  const movePlan = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= plans.length) return;
    const next = [...plans];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onChange({ ...data, plans: next });
  };

  const inputClass =
    'w-full rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Personnaliser votre page"
    >
      <div className="flex h-full w-full max-w-lg flex-col border-l border-white/10 bg-[#121218] text-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Personnaliser votre page
            </h2>
            <p className="text-xs text-slate-400">
              {saveStatus === 'saving'
                ? 'Enregistrement sur le serveur...'
                : saveStatus === 'saved'
                  ? '✓ Enregistré pour tous les visiteurs'
                  : saveStatus === 'error'
                    ? saveError || 'Erreur de sauvegarde'
                    : 'Modifiez vos informations, formations et FAQ en direct.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReset}
              title="Réinitialiser au modèle d'origine"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Réinitialiser</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer l'éditeur"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-white/10 bg-black/20 px-5 py-2.5">
          {(
            [
              { id: 'profil', label: 'Profil' },
              { id: 'abonnements', label: 'Abonnements' },
              { id: 'liens', label: 'Formations & Liens' },
              { id: 'avis', label: 'Avis' },
              { id: 'faq', label: 'FAQ' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                tab === item.id
                  ? 'bg-amber-400 text-black'
                  : 'text-slate-300 hover:bg-white/10 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {tab === 'profil' && (
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Votre nom complet
                </label>
                <input
                  type="text"
                  value={data.name}
                  onChange={(e) => onChange({ ...data, name: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Bio / Slogan
                </label>
                <textarea
                  rows={2}
                  value={data.bio}
                  onChange={(e) => onChange({ ...data, bio: e.target.value })}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Photo de profil (URL ou fichier local)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={data.avatar}
                    onChange={(e) => onChange({ ...data, avatar: e.target.value })}
                    placeholder="https://..."
                    className={inputClass}
                  />
                  <label className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-400/20">
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Importer</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={data.verified}
                  onChange={(e) =>
                    onChange({ ...data, verified: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-amber-400"
                />
                <span>Afficher le badge certifié bleu</span>
              </label>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                  Points forts (un par ligne, optionnel)
                </label>
                <textarea
                  rows={2}
                  value={(data.highlights ?? []).join('\n')}
                  onChange={(e) =>
                    onChange({
                      ...data,
                      highlights: e.target.value.split('\n'),
                    })
                  }
                  placeholder="Ex: +1 200 élèves formés"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Lien Support / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={data.supportUrl ?? ''}
                    onChange={(e) =>
                      onChange({ ...data, supportUrl: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Nom pied de page
                  </label>
                  <input
                    type="text"
                    value={data.brandName ?? ''}
                    onChange={(e) =>
                      onChange({ ...data, brandName: e.target.value })
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </div>
          )}

          {tab === 'liens' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => addItem('formation')}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Formation</span>
                </button>
                <button
                  type="button"
                  onClick={() => addItem('link')}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Lien</span>
                </button>
                <button
                  type="button"
                  onClick={() => addItem('title')}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Titre de section</span>
                </button>
              </div>

              <div className="space-y-3">
                {data.items.map((item) => (
                  <div
                    key={item.id}
                    className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-amber-300 uppercase">
                        {item.kind === 'title'
                          ? 'Titre de section'
                          : item.kind === 'formation'
                            ? 'Formation'
                            : 'Lien'}
                      </span>
                      <button
                        type="button"
                        onClick={() => removeItem(item.id)}
                        aria-label="Supprimer cet élément"
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <input
                      type="text"
                      value={item.title}
                      onChange={(e) =>
                        updateItem(item.id, { title: e.target.value })
                      }
                      placeholder="Titre"
                      className={inputClass}
                    />

                    {item.kind !== 'title' && (
                      <>
                        <input
                          type="text"
                          value={item.subtitle ?? ''}
                          onChange={(e) =>
                            updateItem(item.id, { subtitle: e.target.value })
                          }
                          placeholder="Sous-titre (optionnel)"
                          className={inputClass}
                        />
                        {item.kind === 'link' && (
                          <input
                            type="text"
                            value={item.url}
                            onChange={(e) =>
                              updateItem(item.id, { url: e.target.value })
                            }
                            placeholder="URL (https://...)"
                            className={inputClass}
                          />
                        )}
                      </>
                    )}

                    {item.kind === 'formation' && (
                      <div className="space-y-2.5 pt-1">
                        <div className="space-y-1.5 rounded-xl border border-emerald-400/25 bg-emerald-500/[0.06] p-2.5">
                          <label className="block text-[11px] font-bold text-emerald-300">
                            Lien reçu par l&apos;élève après paiement SasPay
                          </label>
                          <input
                            type="url"
                            value={item.accessUrl ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, {
                                accessUrl: e.target.value,
                                url: '',
                              })
                            }
                            placeholder="https://t.me/... ou https://drive.google.com/... ou lien vidéo"
                            className={inputClass}
                          />
                          <textarea
                            rows={2}
                            value={item.accessMessage ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { accessMessage: e.target.value })
                            }
                            placeholder="Message ou instructions pour l'élève après paiement (optionnel)"
                            className={inputClass}
                          />
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="number"
                            value={item.price ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, {
                                price: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                            placeholder="Prix"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={item.currency ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { currency: e.target.value })
                            }
                            placeholder="Devise (CFA)"
                            className={inputClass}
                          />
                          <input
                            type="text"
                            value={item.cta ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { cta: e.target.value })
                            }
                            placeholder="Bouton"
                            className={inputClass}
                          />
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={item.image ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, { image: e.target.value })
                            }
                            placeholder="URL image bannière"
                            className={inputClass}
                          />
                          <label className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15">
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Image</span>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleItemImageUpload(item.id, e)}
                              className="hidden"
                            />
                          </label>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                            <input
                              type="checkbox"
                              checked={Boolean(item.promoOn)}
                              onChange={(e) =>
                                updateItem(item.id, {
                                  promoOn: e.target.checked,
                                  promoEnd: e.target.checked
                                    ? item.promoEnd ||
                                      new Date(
                                        Date.now() + 3 * 86400000
                                      ).toISOString()
                                    : undefined,
                                })
                              }
                              className="h-4 w-4 rounded accent-amber-400"
                            />
                            <span>Activer badge PROMO</span>
                          </label>
                          <input
                            type="number"
                            value={item.oldPrice ?? ''}
                            onChange={(e) =>
                              updateItem(item.id, {
                                oldPrice: e.target.value
                                  ? Number(e.target.value)
                                  : undefined,
                              })
                            }
                            placeholder="Ancien prix barré"
                            className="w-36 rounded-xl border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-amber-400 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === 'avis' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={addReview}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ajouter un avis</span>
              </button>

              {data.reviews.map((review, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={review.author}
                      onChange={(e) =>
                        updateReview(idx, { author: e.target.value })
                      }
                      placeholder="Auteur"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => removeReview(idx)}
                      aria-label="Supprimer cet avis"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={review.text}
                    onChange={(e) =>
                      updateReview(idx, { text: e.target.value })
                    }
                    placeholder="Témoignage..."
                    className={inputClass}
                  />
                </div>
              ))}
            </div>
          )}

          {tab === 'faq' && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={addFaq}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ajouter une question</span>
              </button>

              {data.faq.map((entry, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      type="text"
                      value={entry.q}
                      onChange={(e) => updateFaq(idx, { q: e.target.value })}
                      placeholder="Question"
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => removeFaq(idx)}
                      aria-label="Supprimer cette question"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  <textarea
                    rows={3}
                    value={entry.a}
                    onChange={(e) => updateFaq(idx, { a: e.target.value })}
                    placeholder="Réponse..."
                    className={inputClass}
                  />
                </div>
              ))}
            </div>
          )}

          {tab === 'abonnements' && (
            <div className="space-y-5">
              {/* SasPay integration status */}
              <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white uppercase">
                    SasPay (saspay.me)
                  </span>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                      saspayConfigured
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-amber-400/20 text-amber-300'
                    }`}
                  >
                    {saspayConfigured ? 'Connecté' : 'Secrets requis'}
                  </span>
                </div>
                {saspayConfigured ? (
                  <p className="leading-relaxed text-slate-300">
                    Le paiement en ligne SasPay (Wave, Orange Money, MTN, Moov, Carte) est actif.
                  </p>
                ) : (
                  <div className="space-y-2 leading-relaxed text-slate-300">
                    <p>
                      Par sécurité, vos clés secrètes ne doivent jamais être saisies dans l&apos;interface web. Ajoutez-les uniquement côté serveur dans{' '}
                      <strong className="text-amber-300">Settings &gt; Secrets</strong> :
                    </p>
                    <ol className="list-inside list-decimal space-y-1 text-[11px] text-slate-200">
                      <li>
                        <code className="rounded bg-black/40 px-1 py-0.5 text-amber-200">SASPAY_API_KEY</code>{' '}
                        (<code className="text-slate-400">sk_test_...</code> ou <code className="text-slate-400">sk_live_...</code> depuis app.saspay.me)
                      </li>
                      <li>
                        <code className="rounded bg-black/40 px-1 py-0.5 text-amber-200">SASPAY_WEBHOOK_SECRET</code>{' '}
                        (<code className="text-slate-400">signing_secret</code> du webhook créé)
                      </li>
                      <li>
                        <code className="rounded bg-black/40 px-1 py-0.5 text-amber-200">APP_URL</code>{' '}
                        (URL publique https:// de votre site, sans / final)
                      </li>
                    </ol>
                  </div>
                )}
                <div className="space-y-1.5 rounded-xl border border-white/10 bg-black/35 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      URL du webhook SasPay :
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyWebhook()}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                        webhookCopyState === 'copied'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-amber-400 text-black hover:bg-amber-300'
                      }`}
                    >
                      {webhookCopyState === 'copied' ? (
                        <>
                          <Check className="h-3 w-3" aria-hidden="true" />
                          <span>Copié !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" aria-hidden="true" />
                          <span>Copier Webhook</span>
                        </>
                      )}
                    </button>
                  </div>
                  <input
                    ref={webhookInputRef}
                    type="text"
                    readOnly
                    value={webhookUrl}
                    aria-label="URL du webhook SasPay"
                    onClick={(e) => {
                      e.currentTarget.select();
                      e.currentTarget.setSelectionRange(0, webhookUrl.length);
                    }}
                    className="w-full select-all rounded-lg border border-white/10 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-amber-200 focus:border-amber-400 focus:outline-none"
                  />
                  {webhookCopyState === 'selected' && (
                    <p className="text-[11px] text-amber-300">
                      URL sélectionnée ci-dessus : maintenez pour copier (ou Ctrl+C).
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={saspayCheckLoading}
                    onClick={() => void handleCheckSasPay()}
                    className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white transition hover:bg-white/15 disabled:opacity-50"
                  >
                    {saspayCheckLoading
                      ? 'Vérification...'
                      : 'Tester la connexion SasPay'}
                  </button>
                  {saspayCheckResult?.mode && (
                    <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[10px] uppercase text-amber-300">
                      Mode {saspayCheckResult.mode}
                    </span>
                  )}
                </div>

                {saspayCheckResult && (
                  <div className="space-y-1 rounded-xl border border-white/10 bg-black/30 p-2.5 text-[11px] text-slate-300">
                    <p>
                      • API publique SasPay (/countries/) :{' '}
                      <strong className={saspayCheckResult.countriesOk ? 'text-emerald-300' : 'text-rose-300'}>
                        {saspayCheckResult.countriesOk
                          ? `OK (${saspayCheckResult.countriesCount} pays)`
                          : 'Échec'}
                      </strong>
                    </p>
                    <p>
                      • Clé API (/pricing/my-rates/) :{' '}
                      <strong className={saspayCheckResult.ratesOk ? 'text-emerald-300' : 'text-rose-300'}>
                        {saspayCheckResult.ratesOk
                          ? `OK (${saspayCheckResult.networksCount} réseaux)`
                          : saspayCheckResult.ratesError || 'SASPAY_API_KEY manquante'}
                      </strong>
                    </p>
                    <p>
                      • Secret Webhook :{' '}
                      <strong className={saspayCheckResult.webhookConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                        {saspayCheckResult.webhookConfigured ? 'Configuré' : 'Manquant'}
                      </strong>
                    </p>
                  </div>
                )}
              </div>

              {/* Protection de l'accès IA */}
              <div className="space-y-3 rounded-2xl border border-amber-400/30 bg-amber-400/[0.05] p-3.5">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-300 uppercase">
                  <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Protection & Accès IA</span>
                </div>

                <label className="flex cursor-pointer items-center gap-2.5 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={data.aiSubscriptionRequired ?? true}
                    onChange={(e) =>
                      onChange({
                        ...data,
                        aiSubscriptionRequired: e.target.checked,
                      })
                    }
                    className="h-4 w-4 rounded accent-amber-400"
                  />
                  <span>Réserver l&apos;analyse IA uniquement aux abonnés actifs</span>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300 uppercase">
                  Formules affichées
                </span>
                <button
                  type="button"
                  onClick={addPlan}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-black hover:bg-amber-300"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ajouter un abonnement</span>
                </button>
              </div>

              {plans.map((plan, index) => (
                <div
                  key={plan.id}
                  className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-amber-300 uppercase">
                      {plan.duration || 'Offre'}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={index === 0}
                        onClick={() => movePlan(index, -1)}
                        aria-label="Monter ce plan"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={index === plans.length - 1}
                        onClick={() => movePlan(index, 1)}
                        aria-label="Descendre ce plan"
                        className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removePlan(plan.id)}
                        aria-label="Supprimer cet abonnement"
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-300"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={plan.duration}
                      onChange={(e) =>
                        updatePlan(plan.id, { duration: e.target.value })
                      }
                      placeholder="Durée (ex : 1 semaine)"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={plan.badgeText ?? ''}
                      onChange={(e) =>
                        updatePlan(plan.id, { badgeText: e.target.value })
                      }
                      placeholder="Mention (ex : Populaire)"
                      className={inputClass}
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      value={plan.price}
                      onChange={(e) =>
                        updatePlan(plan.id, {
                          price: Number(e.target.value) || 0,
                        })
                      }
                      placeholder="Prix"
                      className={inputClass}
                    />
                    <input
                      type="number"
                      value={plan.oldPrice ?? ''}
                      onChange={(e) =>
                        updatePlan(plan.id, {
                          oldPrice: e.target.value
                            ? Number(e.target.value)
                            : undefined,
                        })
                      }
                      placeholder="Ancien prix"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={plan.currency}
                      onChange={(e) =>
                        updatePlan(plan.id, { currency: e.target.value })
                      }
                      placeholder="Devise"
                      className={inputClass}
                    />
                  </div>

                  <input
                    type="text"
                    value={plan.subtitle ?? ''}
                    onChange={(e) =>
                      updatePlan(plan.id, { subtitle: e.target.value })
                    }
                    placeholder="Description courte"
                    className={inputClass}
                  />

                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={plan.url ?? ''}
                      onChange={(e) =>
                        updatePlan(plan.id, { url: e.target.value })
                      }
                      placeholder="Lien de paiement (optionnel)"
                      className={inputClass}
                    />
                    <input
                      type="text"
                      value={plan.cta ?? ''}
                      onChange={(e) =>
                        updatePlan(plan.id, { cta: e.target.value })
                      }
                      placeholder="Bouton (ex : S'abonner)"
                      className={inputClass}
                    />
                  </div>

                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={Boolean(plan.featured)}
                      onChange={(e) =>
                        updatePlan(plan.id, { featured: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-amber-400"
                    />
                    <span>Mettre cette offre en avant</span>
                  </label>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
