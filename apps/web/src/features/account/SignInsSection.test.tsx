import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { expectNoAxeViolations } from '../../test/axe';
import { mockApi, testUser } from '../../test/mockApi';
import { renderApp } from '../../test/renderApp';

describe('recent sign-ins (ADR 049)', () => {
  it('lists when, how and from what, and makes a failed try plain in words', async () => {
    const event = { ip: '203.0.113.7', userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/143.0.0.0 Safari/537.36' };
    mockApi({
      'GET /api/auth/me': () => ({ body: { user: testUser } }),
      'GET /api/account/sign-ins': () => ({
        body: {
          signIns: [
            { ...event, id: '1', method: 'password', succeeded: false, createdAt: '2026-12-28T10:00:00.000Z' },
            { ...event, id: '2', method: 'password', succeeded: true, createdAt: '2026-12-27T10:00:00.000Z' },
          ],
        },
      }),
    });
    await renderApp('/account');
    const section = await screen.findByRole('region', { name: 'Recent sign-ins' });
    const items = await within(section).findAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Failed sign-in: wrong password');
    expect(items[1]).toHaveTextContent('Signed in with a password');
    expect(items[1]).toHaveTextContent('Chrome on Windows · 203.0.113.7');
    expect(items[1]).toHaveTextContent('Dec 27, 2026');
    await expectNoAxeViolations();
  }, 60_000);
});
