import { towerAxios } from 'boot/axios';
import { PasswordSource } from 'components/configuration/passwords';

/**
 * The value of one saved password. The server checks that the user may see
 * it and records the request.
 */
export const revealPassword = async (
	source: PasswordSource,
	signal: AbortSignal,
) => {
	const response = await towerAxios.post(
		`${source.kind}/${source.id}/reveal`,
		{ name: source.name },
		{ signal },
	);
	return `${response.data?.value ?? ''}`;
};
