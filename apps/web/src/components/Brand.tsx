import { Link } from 'react-router-dom';
import { cx } from '../lib/cx';

/** The company behind HearthNest. One place, so it is never spelled two ways. */
export const COMPANY = 'Mango Enterprises';

/**
 * The mango on its own. Decorative wherever the company is already named beside it; give it a
 * `label` on the rare screen where the mark stands alone.
 */
export function BrandMark({ className, label }: { className?: string; label?: string }) {
  return <span {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} className={cx('brand-mark', className)} />;
}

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

/**
 * The product name with the Mango Enterprises logo beside it. Phones have no room for the whole
 * logo in the header, so they get the mango alone.
 */
export function Wordmark({ size = 'default', asText = false, className }: WordmarkProps) {
  const large = size === 'large';
  const inner = (
    <>
      <span className={cx('font-serif font-semibold leading-none text-ink', large ? 'text-2xl' : 'text-xl')}>HearthNest</span>
      <span aria-hidden="true" className={cx('w-px shrink-0 bg-line-strong opacity-60', large ? 'h-9' : 'h-7')} />
      <BrandMark className={cx('shrink-0 sm:hidden', large ? 'h-10' : 'h-8')} />
      <BrandLockup decorative className={cx('hidden shrink-0 sm:inline-block', large ? 'h-12' : 'h-10')} />
    </>
  );
  const classes = cx('inline-flex min-h-11 items-center gap-3', className);
  if (asText) {
    return (
      <span role="img" aria-label={`HearthNest by ${COMPANY}`} className={classes}>
        {inner}
      </span>
    );
  }
  return (
    <Link to="/" className={classes} aria-label={`HearthNest by ${COMPANY} — home`}>
      {inner}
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
      <p className="text-sm text-ink-faint">HearthNest is provided by {COMPANY}.</p>
    </footer>
  );
}
