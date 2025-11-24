import { apiRequest } from '$lib/api/client';
import { MessagesPageSchema, type MessagesPage } from '$lib/api/schemas';

export interface GetMessagesParams {
	conversationId: string;
	limit?: number;
	cursor?: string;
}

export async function getMessages(params: GetMessagesParams): Promise<MessagesPage> {
	const { conversationId, limit, cursor } = params;
	const query = new URLSearchParams();
	if (limit !== undefined) query.set('limit', String(limit));
	if (cursor) query.set('cursor', cursor);
	const queryString = query.toString();
	const path =
		queryString.length > 0
			? `/conversations/${conversationId}/messages?${queryString}`
			: `/conversations/${conversationId}/messages`;

	return apiRequest(path, { method: 'GET' }, MessagesPageSchema);
}
