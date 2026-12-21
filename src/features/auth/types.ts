export interface SessionIdentity {
  id: string;
  email: string;
}

export interface AuthProviderStatus {
  googleEnabled: boolean;
}

export interface AccountSummary {
  email: string;
  emailVerified: boolean;
  provider: "google" | null;
  createdAt: string;
}
