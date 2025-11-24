import { apiRequest } from '$lib/api/client';
import { AuthResponseSchema, UserSchema, type AuthResponse, type User } from '$lib/api/schemas';

export interface RegisterPayload {
	email: string;
	username: string;
	password: string;
	displayName: string;
}

export interface LoginPayload {
	username: string;
	password: string;
}

const MeResponseSchema = UserSchema;

export async function register(payload: RegisterPayload): Promise<AuthResponse> {
	return apiRequest('/auth/register', { method: 'POST', body: payload }, AuthResponseSchema);
}

export async function login(payload: LoginPayload): Promise<AuthResponse> {
	return apiRequest('/auth/login', { method: 'POST', body: payload }, AuthResponseSchema);
}

export async function getMe(): Promise<User> {
	return apiRequest('/auth/me', { method: 'GET' }, MeResponseSchema);
}
