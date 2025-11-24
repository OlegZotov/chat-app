import { z } from 'zod';
import { apiRequest } from '$lib/api/client';
import { ConversationSchema, type Conversation } from '$lib/api/schemas';

const ConversationsListSchema = z.array(ConversationSchema);

export async function getConversations(): Promise<Conversation[]> {
	return apiRequest('/conversations', { method: 'GET' }, ConversationsListSchema);
}

export async function getConversation(id: string): Promise<Conversation> {
	return apiRequest(`/conversations/${id}`, { method: 'GET' }, ConversationSchema);
}

export async function createConversation(participantId: string): Promise<Conversation> {
	return apiRequest(
		'/conversations',
		{
			method: 'POST',
			body: { participantId }
		},
		ConversationSchema
	);
}
