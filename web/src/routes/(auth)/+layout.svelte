<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { authStore, type AuthState } from '$lib/stores/auth';
	import type { Snippet } from 'svelte';

	interface Props {
		children: Snippet;
	}

	let { children }: Props = $props();
	let authState = $state<AuthState>({
		user: null,
		accessToken: null,
		isInitialized: false,
		isSubmitting: false,
		error: null
	});

	const redirectIfAuthenticated = (state: AuthState): void => {
		if (state.isInitialized && state.user) {
			void goto(resolve('/chats'));
		}
	};

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
			authState = state;
			redirectIfAuthenticated(state);
		});

		return () => {
			unsubscribe();
		};
	});
</script>

{#if !authState.isInitialized}
	<div>Loading...</div>
{:else if !authState.user}
	<div class="auth-root">
		<div class="auth-card">
			{@render children()}
		</div>
	</div>
{/if}
