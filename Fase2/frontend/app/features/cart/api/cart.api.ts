import axios from 'axios';
import type {
  AddCartItemInput,
  Cart,
  UpdateCartItemInput,
} from '../model/cart.types';

const cartApi = axios.create({
  baseURL: '/api',
  timeout: 15_000,
  withCredentials: true,
  headers: { Accept: 'application/json' },
});

function authConfig(accessToken: string) {
  return { headers: { Authorization: `Bearer ${accessToken}` } };
}

export async function fetchCurrentCart(accessToken: string): Promise<Cart> {
  const { data } = await cartApi.get<Cart>(
    '/carts/current',
    authConfig(accessToken),
  );
  return data;
}

export async function addCartItem(
  input: AddCartItemInput,
  accessToken: string,
): Promise<Cart> {
  const { data } = await cartApi.post<Cart>(
    '/carts/current/items',
    input,
    authConfig(accessToken),
  );
  return data;
}

export async function updateCartItem(
  sku: string,
  input: UpdateCartItemInput,
  accessToken: string,
): Promise<Cart> {
  const { data } = await cartApi.patch<Cart>(
    `/carts/current/items/${encodeURIComponent(sku)}`,
    input,
    authConfig(accessToken),
  );
  return data;
}

export async function removeCartItem(
  sku: string,
  expectedVersion: number | undefined,
  accessToken: string,
): Promise<Cart> {
  const { data } = await cartApi.delete<Cart>(
    `/carts/current/items/${encodeURIComponent(sku)}`,
    { ...authConfig(accessToken), params: { expectedVersion } },
  );
  return data;
}

export async function clearCurrentCart(
  expectedVersion: number | undefined,
  accessToken: string,
): Promise<Cart> {
  const { data } = await cartApi.delete<Cart>('/carts/current', {
    ...authConfig(accessToken),
    params: { expectedVersion },
  });
  return data;
}
