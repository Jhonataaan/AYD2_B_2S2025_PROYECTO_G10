import { Suspense } from 'react';
import { AuthScreen } from './components/auth-screen';

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-700 border-t-transparent" />
        </div>
      }
    >
      <AuthScreen />
    </Suspense>
  );
}
