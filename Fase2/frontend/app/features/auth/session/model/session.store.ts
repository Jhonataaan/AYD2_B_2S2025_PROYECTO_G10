import { create } from 'zustand';
import type { AuthenticationResponse, AuthenticatedUser } from './session.types';

export type SessionStatus = 'checking' | 'authenticated' | 'anonymous';

interface SessionState {
  user: AuthenticatedUser | null;
  accessToken: string | null;
  status: SessionStatus;
  establish: (authentication: AuthenticationResponse) => void;
  clear: () => void;
}

export const useSessionStore = create<SessionState>((set) => ({
  user: null,
  accessToken: null,
  status: 'checking',
  establish: ({ accessToken, user }) =>
    set({ accessToken, user, status: 'authenticated' }),
  clear: () => set({ accessToken: null, user: null, status: 'anonymous' }),
}));
