export class InvalidSessionError extends Error {
  constructor() {
    super('The refresh session is invalid or expired.');
  }
}

export class ReusedRefreshTokenError extends Error {
  constructor() {
    super('A previously rotated refresh token was reused.');
  }
}
