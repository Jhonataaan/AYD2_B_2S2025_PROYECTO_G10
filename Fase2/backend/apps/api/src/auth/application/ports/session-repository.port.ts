export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');

export interface SessionMetadata {
  userAgent?: string;
  ipAddress?: string;
}

export interface SessionRotation {
  userId: string;
}

export interface SessionRepositoryPort {
  create(
    userId: string,
    refreshTokenHash: string,
    expiresAt: Date,
    metadata: SessionMetadata,
  ): Promise<void>;
  rotate(
    currentTokenHash: string,
    nextTokenHash: string,
    nextExpiresAt: Date,
    metadata: SessionMetadata,
  ): Promise<SessionRotation>;
  revokeByTokenHash(refreshTokenHash: string): Promise<void>;
}
