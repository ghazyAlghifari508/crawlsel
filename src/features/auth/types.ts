export interface SessionIdentity {
  id: string;
  email: string;
}

export interface AuthProviderStatus {
  googleEnabled: boolean;
}

export interface AccountSummary {
  name: string;
  image: string | null;
  email: string;
  emailVerified: boolean;
  provider: "google" | null;
  createdAt: string;
}
