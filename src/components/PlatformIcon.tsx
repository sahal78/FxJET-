import {
  Link2,
  MessageCircle,
  Music2,
  Send,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';

export function VerifiedBadge({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`inline-block shrink-0 ${className}`}
      role="img"
      aria-label="Compte certifié"
    >
      <path
        fill="#1d9bf0"
        d="M22.25 12c0-1.43-.88-2.67-2.19-3.34.46-1.39.2-2.9-.81-3.91s-2.52-1.27-3.91-.81c-.66-1.31-1.91-2.19-3.34-2.19s-2.67.88-3.33 2.19c-1.4-.46-2.91-.2-3.92.81s-1.26 2.52-.8 3.91C2.63 9.33 1.75 10.57 1.75 12s.88 2.67 2.19 3.34c-.46 1.39-.2 2.9.81 3.91s2.52 1.26 3.91.81c.67 1.31 1.91 2.19 3.34 2.19s2.68-.88 3.34-2.19c1.39.45 2.9.2 3.91-.81s1.27-2.52.81-3.91c1.31-.67 2.19-1.91 2.19-3.34z"
      />
      <path
        fill="#fff"
        d="M10.54 16.2 6.8 12.46l1.41-1.42 2.26 2.26 4.8-5.23 1.47 1.36-6.2 6.77z"
      />
    </svg>
  );
}

export function BrandMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-teal-500 to-teal-700 ${className}`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 100 100" className="h-[70%] w-[70%]">
        <rect x="14" y="44" width="16" height="34" rx="5" fill="#fff" fillOpacity="0.75" />
        <rect x="21" y="34" width="2.6" height="54" rx="1.3" fill="#fff" fillOpacity="0.75" />
        <rect x="38" y="26" width="16" height="52" rx="5" fill="#fff" />
        <rect x="45" y="14" width="2.6" height="74" rx="1.3" fill="#fff" />
        <path
          d="M64 12c17 6 24 21 24 38s-7 32-24 38"
          stroke="#fff"
          strokeWidth="13"
          fill="none"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}

export function PlatformIcon({ url }: { url: string | null }) {
  const lower = (url ?? '').toLowerCase();

  const wrap = (background: string, icon: ReactNode) => (
    <span
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white"
      style={{ background }}
      aria-hidden="true"
    >
      {icon}
    </span>
  );

  if (lower.includes('chat.whatsapp.com')) {
    return wrap('#16a34a', <Users className="h-5 w-5" />);
  }
  if (lower.includes('wa.me') || lower.includes('whatsapp')) {
    return wrap('#16a34a', <MessageCircle className="h-5 w-5" />);
  }
  if (lower.includes('youtube') || lower.includes('youtu.be')) {
    return wrap(
      '#ef4444',
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden="true">
        <path d="M8 5.5v13l11-6.5z" />
      </svg>
    );
  }
  if (lower.includes('facebook') || lower.includes('fb.')) {
    return wrap('#1877f2', <span className="text-xl leading-none font-black">f</span>);
  }
  if (lower.includes('instagram')) {
    return wrap(
      'linear-gradient(45deg,#f59e0b,#ec4899,#8b5cf6)',
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        aria-hidden="true"
      >
        <rect x="3" y="3" width="18" height="18" rx="5" />
        <circle cx="12" cy="12" r="4" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" />
      </svg>
    );
  }
  if (lower.includes('tiktok')) {
    return wrap('#111111', <Music2 className="h-5 w-5" />);
  }
  if (lower.includes('t.me') || lower.includes('telegram')) {
    return wrap('#229ed9', <Send className="h-5 w-5" />);
  }
  if (
    lower.includes('djofi') ||
    lower.includes('myp2pmanager') ||
    lower.includes('play.google')
  ) {
    return <BrandMark className="h-10 w-10" />;
  }

  return wrap('rgba(255,255,255,0.12)', <Link2 className="h-5 w-5" />);
}
