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

	const redirectIfUnauthenticated = (state: AuthState): void => {
		if (state.isInitialized && !state.user) {
			void goto(resolve('/login'));
		}
	};

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
			authState = state;
			redirectIfUnauthenticated(state);
		});

		return () => {
			unsubscribe();
		};
	});

	const handleLogout = (): void => {
		authStore.logout();
		void goto(resolve('/login'));
	};
</script>

{#if !authState.isInitialized}
	<div>Loading...</div>
{:else if authState.user}
	<div class="app-root">
		<header class="app-header">
			<div class="container-60 app-header-inner">
				<div>
					<strong>Welcome, {authState.user.displayName || authState.user.username}</strong>
				</div>
				<div class="app-nav">
					<a href={resolve('/chats')}>Chats</a>
					<a href={resolve('/users')}>Users</a>
					<button type="button" onclick={handleLogout}>Logout</button>
				</div>
			</div>
		</header>

		<main class="app-main">
			<div class="container-60">
				{@render children()}
			</div>
		</main>
	</div>
{/if}
