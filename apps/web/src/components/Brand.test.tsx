import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BrandFooter, BrandLockup, BrandMark, COMPANY, Wordmark } from './Brand';

const inRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

describe('Mango Enterprises branding (ADR 048)', () => {
  it('names the product and the company once, and links home', () => {
    inRouter(<Wordmark />);
    const home = screen.getByRole('link', { name: `HearthNest by ${COMPANY} — home` });
    expect(home).toHaveAttribute('href', '/');
    expect(home).toHaveTextContent('HearthNest');
    // The logo beside the name is decoration: the link's own name already says both.
    expect(home.querySelector('.brand-lockup')).toHaveAttribute('aria-hidden', 'true');
    expect(home.querySelector('.brand-mark')).toHaveAttribute('aria-hidden', 'true');
  });

  it('gives the lockup a name of its own, since no text sits beside it', () => {
    render(<BrandLockup />);
    expect(screen.getByRole('img', { name: COMPANY })).toHaveClass('brand-lockup');
  });

  it('labels a mark that stands alone', () => {
    render(<BrandMark label="Mango" />);
    expect(screen.getByRole('img', { name: 'Mango' })).toHaveClass('brand-mark');
  });

  it('puts the footer lockup inside a landmark, so no content sits outside one', () => {
    render(<BrandFooter />);
    expect(screen.getByRole('contentinfo')).toHaveTextContent(`HearthNest is provided by ${COMPANY}.`);
  });
});
