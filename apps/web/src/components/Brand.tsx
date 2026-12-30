import { Link } from 'react-router-dom';
import { cx } from '../lib/cx';

/** The company, and the only name the app goes by (ADR 050). One place, so it is never spelled two ways. */
export const COMPANY = 'Mango Enterprises';

/** The full Mango Enterprises logo: the mango and the name. Decorative when `decorative` is set. */
export function BrandLockup({ className, decorative = false }: { className?: string; decorative?: boolean }) {
  return <span {...(decorative ? { 'aria-hidden': true } : { role: 'img', 'aria-label': COMPANY })} className={cx('brand-lockup', className)} />;
}

interface WordmarkProps {
  /** `large` is for screens outside the app shell, where the lockup carries the page. */
  size?: 'default' | 'large';
  /** Renders as plain text instead of a link — for the one screen that is already home. */
  asText?: boolean;
  className?: string;
}

/** The Mango Enterprises logo at the top left of every page. The app has no name of its own. */
export function Wordmark({ size = 'default', asText = false, className }: WordmarkProps) {
  const logoSize = size === 'large' ? 'h-14' : 'h-11';
  const classes = cx('inline-flex min-h-11 shrink-0 items-center', className);
  if (asText) {
    return (
      <span className={classes}>
        <BrandLockup className={logoSize} />
      </span>
    );
  }
  return (
    <Link to="/" className={classes} aria-label={`${COMPANY} — home`}>
      <BrandLockup decorative className={logoSize} />
    </Link>
  );
}

/**
 * The Mango Enterprises logo, quietly, at the foot of the screens people outside the firm see: sign-in,
 * an invitation, a shared tree. Inside the app the header wordmark already says it.
 */
export function BrandFooter({ className }: { className?: string }) {
  return (
    <footer className={cx('flex flex-col items-center gap-2 border-t border-line px-4 py-6 text-center', className)}>
      <BrandLockup className="h-12" />
      <p className="text-sm text-ink-faint">Provided by {COMPANY}.</p>
    </footer>
  );
}
