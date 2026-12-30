import { PASSWORD_MIN_LENGTH, signUpSchema } from '@kinfolk/shared/schemas/auth';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { FormAlert } from '../../components/FormAlert';
import { PasswordField } from '../../components/PasswordField';
import { TextField } from '../../components/TextField';
import { useForm } from '../../lib/useForm';
import { safeReturnTo } from '../../routes/guards';
import { AuthLayout } from './AuthLayout';
import { authApi } from './authApi';
import { GoogleButton } from './GoogleButton';

export function Component() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = safeReturnTo(params.get('returnTo'));

  const expired = params.get('expired') === '1' ? 'That code has expired. Fill in your details again to get a new one.' : null;

  const form = useForm({
    schema: signUpSchema,
    initialValues: { firstName: '', lastName: '', email: '', password: '' },
    labels: { firstName: 'First name', lastName: 'Last name', email: 'Email', password: 'Password' },
    idPrefix: 'sign-up',
    onSubmit: async (values) => {
      await authApi.signUp(values);
      navigate(returnTo === '/' ? '/signup/verify' : `/signup/verify?${new URLSearchParams({ returnTo })}`);
    },
  });

  return (
    <AuthLayout
      title="Create your account"
      intro="Build client family trees and export them as clean, printable charts."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to={returnTo === '/' ? '/login' : `/login?${new URLSearchParams({ returnTo })}`}
            className="font-semibold text-accent underline underline-offset-4"
          >
            Sign in
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <FormAlert message={form.formError ?? expired} alertRef={form.formErrorRef} />
        <GoogleButton returnTo={returnTo} />
        <form noValidate onSubmit={form.handleSubmit} className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField field={form.field('firstName')} label="First name" autoComplete="given-name" required />
            <TextField field={form.field('lastName')} label="Last name" autoComplete="family-name" required />
          </div>
          <TextField field={form.field('email')} label="Email" type="email" autoComplete="email" required />
          <PasswordField
            field={form.field('password')}
            label="Password"
            hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence is easy to remember.`}
            autoComplete="new-password"
            required
          />
          <Button type="submit" variant="primary" pending={form.submitting} pendingLabel="Sending your code…" className="w-full">
            Create account
          </Button>
        </form>
      </div>
    </AuthLayout>
  );
}
