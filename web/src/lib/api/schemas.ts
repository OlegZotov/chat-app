import { z } from 'zod';

export const UserSchema = z.object({
	id: z.string(),
	username: z.string(),
	displayName: z.string(),
	email: z.string().email(),
	createdAt: z.string(),
	updatedAt: z.string()
});

export const AuthResponseSchema = z.object({
	accessToken: z.string(),
	user: UserSchema
});

export const MessageSchema = z.object({
	id: z.string(),
	conversationId: z.string(),
	senderId: z.string(),
	content: z.string(),
	createdAt: z.string(),
	updatedAt: z.string()
});

export const ConversationSchema = z.object({
	id: z.string(),
	participants: z.array(UserSchema),
	createdAt: z.string(),
	updatedAt: z.string(),
	lastMessageAt: z.string().optional()
});

export const MessagesPageSchema = z.object({
	items: z.array(MessageSchema),
	nextCursor: z.string().optional(),
	hasMore: z.boolean()
});

export const SuccessResponseSchema = z.object({
	success: z.boolean()
});

export const PaginationMetaSchema = z.object({
	total: z.number(),
	page: z.number(),
	limit: z.number(),
	pages: z.number()
});

export const UsersListResponseSchema = z.object({
	items: z.array(UserSchema),
	meta: PaginationMetaSchema
});

export type User = z.infer<typeof UserSchema>;
export type Message = z.infer<typeof MessageSchema>;
export type Conversation = z.infer<typeof ConversationSchema>;
export type AuthResponse = z.infer<typeof AuthResponseSchema>;
export type UsersListResponse = z.infer<typeof UsersListResponseSchema>;
export type MessagesPage = z.infer<typeof MessagesPageSchema>;
export type SuccessResponse = z.infer<typeof SuccessResponseSchema>;
