/** Datos que necesita el caso de uso para crear un cliente. */
export interface CreateClientAccountInput {
  email: string;
  fullName: string;
  passwordHash: string;
  nit?: string;
  cui?: string;
  phone?: string;
  address?: string;
}
