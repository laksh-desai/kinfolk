import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { BrandFooter, BrandLockup, COMPANY, Wordmark } from './Brand';

const inRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>);

describe('Mango Enterprises branding (ADR 050)', () => {
  it('shows the company logo alone, and links home', () => {
    inRouter(<Wordmark />);
    const home = screen.getByRole('link', { name: `${COMPANY} — home` });
    expect(home).toHaveAttribute('href', '/');
    // The logo is decoration here: the link's own name already says it.
    expect(home.querySelector('.brand-lockup')).toHaveAttribute('aria-hidden', 'true');
  });

  it('gives the lockup a name of its own, since no text sits beside it', () => {
    render(<BrandLockup />);
    expect(screen.getByRole('img', { name: COMPANY })).toHaveClass('brand-lockup');
  });

  it('puts the footer lockup inside a landmark, so no content sits outside one', () => {
    render(<BrandFooter />);
    expect(screen.getByRole('contentinfo')).toHaveTextContent(`Provided by ${COMPANY}.`);
  });
});
