<script lang="ts">
	import '../app.css';
	import { onMount, type Snippet } from 'svelte';
	import { authStore, type AuthState } from '$lib/stores/auth';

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

	$effect(() => {
		const unsubscribe = authStore.subscribe((state) => {
			authState = state;
		});

		return () => {
			unsubscribe();
		};
	});

	onMount(() => {
		if (!authState.isInitialized) {
			void authStore.restore();
		}
	});
</script>

<div>
	{#if !authState.isInitialized}
		<div>Loading...</div>
	{:else}
		{@render children()}
	{/if}
</div>
