import type { SignInHistoryDto } from '@kinfolk/shared/schemas/account';
import { useQuery } from '@tanstack/react-query';
import { ErrorState } from '../../components/ErrorState';
import { LoadingRegion } from '../../components/LoadingRegion';
import { Skeleton } from '../../components/Skeleton';
import { describeDevice } from '../../lib/describeDevice';
import { accountApi } from './accountApi';
import { AccountSection } from './AccountSection';

type SignIn = SignInHistoryDto['signIns'][number];

const METHODS: Record<SignIn['method'], string> = {
  password: 'Signed in with a password',
  google: 'Signed in with Google',
  password_reset: 'Signed in by resetting the password',
  sign_up: 'Account created',
};

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' });

export function SignInsSection() {
  const history = useQuery({ queryKey: ['account', 'sign-ins'], queryFn: accountApi.signIns });
  const signIns = history.data?.signIns ?? [];

  return (
    <AccountSection
      title="Recent sign-ins"
      description="The last 10 times someone signed in to your account, or tried to. If you don’t recognise one, change your password."
    >
      {history.isPending ? (
        <LoadingRegion label="Loading your recent sign-ins">
          <Skeleton className="h-24 w-full" />
        </LoadingRegion>
      ) : history.isError ? (
        <ErrorState error={history.error} onRetry={() => void history.refetch()} retrying={history.isFetching} />
      ) : signIns.length === 0 ? (
        <p className="text-base text-ink-muted">Nothing yet. Your next sign-in will appear here.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {signIns.map((signIn) => (
            <li key={signIn.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-3">
              <div>
                <p className={signIn.succeeded ? 'font-semibold' : 'font-semibold text-danger'}>
                  {signIn.succeeded ? METHODS[signIn.method] : 'Failed sign-in: wrong password'}
                </p>
                <p className="text-base text-ink-muted">
                  {describeDevice(signIn.userAgent)}
                  {signIn.ip ? ` · ${signIn.ip}` : ''}
                </p>
              </div>
              <time dateTime={signIn.createdAt} className="text-base text-ink-muted">
                {when(signIn.createdAt)}
              </time>
            </li>
          ))}
        </ul>
      )}
    </AccountSection>
  );
}
