export interface LoginCredentials {
  identifier: string;
  password: string;
}

export interface RegisterClientInput {
  fullName: string;
  email: string;
  password: string;
  nit?: string;
  phone?: string;
  address?: string;
}
