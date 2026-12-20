import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { towerAxios } from 'boot/axios';
import type { QBtn } from 'quasar';

export const providerApi = '/authenticationProviders';
const states = {
	idle: {
		title: 'Not tested',
		text: 'Sign in through a separate window to check the proposed settings.',
		icon: 'sym_o_info',
		color: '',
	},
	pending: {
		title: 'Testing in progress',
		text: 'Complete sign-in in the provider window, then return here.',
		icon: 'sym_o_hourglass_top',
		color: 'text-primary',
	},
	verified: {
		title: 'Authentication successful',
		text: 'The proposed authentication settings were verified. Testing did not save changes.',
		icon: 'sym_o_check_circle',
		color: 'text-positive',
	},
	failed: {
		title: 'Authentication test failed',
		text: 'Check your credentials, access restrictions and redirect URI, then try again. Saved settings are unchanged.',
		icon: 'sym_o_error',
		color: 'text-negative',
	},
	invalidated: {
		title: 'Test result invalidated',
		text: 'The settings changed or the test expired. Test again before enabling these settings.',
		icon: 'sym_o_warning',
		color: 'text-warning',
	},
};
type State = keyof typeof states;

export function useProviderTest() {
	const button = ref<QBtn>();
	const status = ref<State>('idle');
	const proof = ref<string>();
	const result = computed(() => states[status.value]);
	const running = computed(() => status.value === 'pending');
	let generation = 0;
	let popup: Window | null = null;
	let timer: number | undefined;
	function stop(state: State = 'idle') {
		generation++;
		window.clearTimeout(timer);
		popup?.close();
		popup = null;
		proof.value = undefined;
		status.value = state;
	}
	function invalidate() {
		if (status.value !== 'idle') stop('invalidated');
	}
	function reserve() {
		stop();
		popup = window.open('about:blank', '_blank', 'popup,width=620,height=760');
		if (!popup) return false;
		popup.opener = null;
		status.value = 'pending';
		return true;
	}
	watch(running, async (now, was) => {
		if (!now && was) {
			await nextTick();
			button.value?.$el.focus();
		}
	});
	onBeforeUnmount(() => stop());
	async function run(id: string, settings: unknown) {
		const current = generation;
		const path = providerApi + '/' + id;
		const { data } = await towerAxios.post(path + '/test', settings);
		if (current !== generation || !popup) return;
		popup.location.href = data.url;
		const expires = Date.parse(data.expiresAt);
		const poll = async () => {
			if (current !== generation) return;
			try {
				const response = await towerAxios.post(path + '/test-result', {
					testId: data.testId,
				});
				if (current !== generation) return;
				const state = response.data.status;
				if (state === 'pending' && Date.now() >= expires) {
					stop('invalidated');
					return;
				}
				if (state === 'pending') {
					timer = window.setTimeout(poll, 1200);
				} else if (state === 'verified') {
					stop('verified');
					proof.value = data.testId;
					timer = window.setTimeout(
						invalidate,
						Math.max(0, expires - Date.now()),
					);
				} else stop(state === 'invalidated' ? 'invalidated' : 'failed');
			} catch {
				if (current === generation) stop('failed');
			}
		};
		timer = window.setTimeout(poll, 500);
	}
	return { button, result, proof, running, invalidate, stop, reserve, run };
}
