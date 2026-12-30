import { verifySignUpCodeSchema } from '@kinfolk/shared/schemas/auth';
import { useState } from 'react';
import { Link, redirect, useLoaderData, useNavigate, useSearchParams, type LoaderFunctionArgs } from 'react-router-dom';
import { Button } from '../../components/Button';
import { FormAlert } from '../../components/FormAlert';
import { TextField } from '../../components/TextField';
import { announce } from '../../lib/announcer';
import { queryClient } from '../../lib/queryClient';
import { toast } from '../../lib/toast';
import { useForm } from '../../lib/useForm';
import { safeReturnTo } from '../../routes/guards';
import { AuthLayout } from './AuthLayout';
import { authApi } from './authApi';
import { sessionQuery } from './sessionQuery';

function signUpUrl(returnTo: string, expired = false): string {
  const params = new URLSearchParams({ ...(expired ? { expired: '1' } : {}), ...(returnTo === '/' ? {} : { returnTo }) });
  return params.size > 0 ? `/signup?${params}` : '/signup';
}

/** Restorable on refresh: the pending sign-up lives behind an httpOnly cookie, not in the URL or page state. */
export async function loader({ request }: LoaderFunctionArgs) {
  const status = await authApi.signUpStatus();
  if (status.stage === 'none') {
    return redirect(signUpUrl(safeReturnTo(new URL(request.url).searchParams.get('returnTo')), true));
  }
  return { email: status.email };
}

export function Component() {
  const { email } = useLoaderData() as { email: string };
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get('returnTo'));
  const [resending, setResending] = useState(false);

  const form = useForm({
    schema: verifySignUpCodeSchema,
    initialValues: { code: '' },
    labels: { code: 'Code' },
    idPrefix: 'confirm-email',
    onSubmit: async (values) => {
      const { user } = await authApi.confirmSignUp(values);
      queryClient.setQueryData(sessionQuery.queryKey, user);
      navigate(returnTo, { replace: true });
    },
  });

  const resend = async () => {
    setResending(true);
    try {
      await authApi.resendSignUpCode();
      form.reset({ code: '' });
      toast({ title: 'New code sent', description: 'Use the newest email. Earlier codes no longer work.', tone: 'success' });
      announce('New code sent. Use the newest email.');
    } catch (error) {
      form.applyServerError(error);
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout
      title="Confirm your email"
      intro={`We sent a 6-digit code to ${email}. It can take a minute to arrive — check your spam folder too.`}
      footer={
        <Link to={signUpUrl(returnTo)} className="font-semibold text-accent underline underline-offset-4">
          Use a different email
        </Link>
      }
    >
      <form noValidate onSubmit={form.handleSubmit} className="flex flex-col gap-5">
        <FormAlert message={form.formError} alertRef={form.formErrorRef} />
        <TextField
          field={form.field('code')}
          label="Code"
          hint="The code expires 30 minutes after it was sent."
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
        />
        <Button type="submit" variant="primary" pending={form.submitting} pendingLabel="Checking…" className="w-full">
          Confirm and continue
        </Button>
        <Button variant="secondary" onClick={() => void resend()} pending={resending} pendingLabel="Sending…" className="w-full">
          Send a new code
        </Button>
      </form>
    </AuthLayout>
  );
}
