export class IdentityAlreadyExistsError extends Error {
  constructor() {
    super('An account already exists with the supplied identity data.');
  }
}
