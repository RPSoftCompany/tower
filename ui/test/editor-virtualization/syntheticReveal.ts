import { ref } from 'vue';

// This module replaces the HTTP adapter only in the isolated prototype.
interface Request {
	name: string;
	resolve(response: { data: { value: string } }): void;
	reject(error: unknown): void;
}

const queue: Request[] = [];
export const pending = ref(0);
export const aborted = ref(0);

export const towerAxios = {
	post(path: string, body: { name: string }, config: { signal: AbortSignal }) {
		if (
			!/^(configurations|constantVariables)\/(?:prototype-version|later-version)\/reveal$/.test(
				path,
			)
		) {
			throw new Error('Unexpected prototype operation');
		}
		// Deliberately allow an aborted call to settle. The editor must also
		// guard its completion when cancellation is too late.
		config.signal.addEventListener('abort', () => aborted.value++, {
			once: true,
		});
		return new Promise<{ data: { value: string } }>((resolve, reject) => {
			queue.push({ name: body.name, resolve, reject });
			pending.value = queue.length;
		});
	},
};

export function settleReveal(failed = false) {
	const request = queue.shift();
	pending.value = queue.length;
	if (!request) return;
	if (failed) {
		request.reject({ response: { status: 409 } });
	} else {
		request.resolve({ data: { value: `fictional-reveal-${request.name}` } });
	}
}
