export class AuthenticationError extends Error {
  readonly code = "UNAUTHENTICATED";
  readonly status = 401;

  constructor() {
    super("UNAUTHENTICATED");
    this.name = "AuthenticationError";
  }
}
