<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { chatStore } from '$lib/stores/chat';
	import type { Conversation } from '$lib/api/schemas';
	import dayjs from 'dayjs';

	let conversations = $state<Conversation[]>([]);
	let isLoadingConversations = $state(false);
	let conversationsError = $state<string | null>(null);

	$effect(() => {
		const unsubscribe = chatStore.subscribe((state) => {
			conversations = state.conversations;
			isLoadingConversations = state.isLoadingConversations;
			conversationsError = state.conversationsError;
		});

		return () => {
			unsubscribe();
		};
	});

	$effect(() => {
		if (typeof window === 'undefined') return;
		void chatStore.loadConversations();
	});

	function openConversation(id: string) {
		goto(resolve(`/chats/${id}`));
	}

	function conversationTitle(conversation: Conversation): string {
		return conversation.participants.map((p) => p.displayName || p.username).join(', ');
	}
</script>

<section class="section-card">
	<h1>Chats</h1>

	{#if isLoadingConversations && conversations.length === 0}
		<p>Loading conversations…</p>
	{:else if conversationsError}
		<p>
			Failed to load conversations: {conversationsError}
			<button type="button" onclick={() => chatStore.loadConversations()}>Retry</button>
		</p>
	{:else if conversations.length === 0}
		<p>You have no conversations yet.</p>
	{:else}
		<ul class="item-list">
			{#each conversations as conversation (conversation.id)}
				<li class="item-row" onclick={() => openConversation(conversation.id)}>
					<div class="item-row-title">{conversationTitle(conversation)}</div>
					<div class="item-row-meta">
						{#if conversation.lastMessageAt}
							{dayjs(conversation.lastMessageAt).format('YYYY-MM-DD HH:mm')}
						{:else}
							{dayjs(conversation.updatedAt).format('YYYY-MM-DD HH:mm')}
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</section>
