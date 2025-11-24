import { PUBLIC_API_BASE_URL, PUBLIC_WS_URL } from '$env/static/public';

function requireEnv(value: string | undefined, name: string): string {
	if (value === undefined || value.trim() === '') {
		throw new Error(`${name} is not set`);
	}

	return value;
}

const apiBaseUrl = requireEnv(PUBLIC_API_BASE_URL, 'PUBLIC_API_BASE_URL');
const wsBaseUrl = requireEnv(PUBLIC_WS_URL, 'PUBLIC_WS_URL');

export const config = {
	apiBaseUrl,
	wsBaseUrl
};
