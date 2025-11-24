import { apiRequest } from '$lib/api/client';
import { UsersListResponseSchema, type UsersListResponse } from '$lib/api/schemas';

export interface UsersSearchParams {
	search?: string;
	page?: number;
	limit?: number;
}

export async function searchUsers(params: UsersSearchParams = {}): Promise<UsersListResponse> {
	const { search = '', page = 1, limit = 20 } = params;

	const query = new URLSearchParams();
	if (search) {
		query.set('search', search);
	}
	query.set('page', String(page));
	query.set('limit', String(limit));

	const path = `/users?${query.toString()}`;

	return apiRequest(path, { method: 'GET' }, UsersListResponseSchema);
}
