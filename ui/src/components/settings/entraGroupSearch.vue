<template>
	<div>
		<div class="tw:flex tw:flex-wrap tw:items-end tw:gap-2">
			<q-input
				v-model="prefix"
				autocomplete="off"
				class="tw:min-w-0 tw:flex-1"
				hide-bottom-space
				label="Entra group name"
				maxlength="100"
				outlined
				stack-label
				@keydown.enter.stop.prevent="search"
			/>
			<q-btn
				v-if="pending"
				flat
				label="Cancel search"
				no-caps
				@click="finish('Search cancelled.')"
			/>
			<q-btn
				v-else
				ref="searchButton"
				:disable="prefix.trim().length < 2"
				class="tower-btn-secondary"
				flat
				label="Search groups"
				no-caps
				@click="search"
			/>
		</div>
		<p class="tower-action-row__description" role="status">{{ status }}</p>
		<ul
			v-if="results.length"
			aria-label="Matching Entra groups"
			class="tw:m-0 tw:max-h-48 tw:list-none tw:overflow-auto tw:p-0"
		>
			<li v-for="group of results" :key="group.id">
				<q-btn
					align="left"
					class="tw:w-full"
					flat
					no-caps
					@click="emit('select', group)"
				>
					<span class="tw:min-w-0 tw:text-left">
						<span class="tw:block fullWordWrap">{{ group.displayName }}</span>
						<span class="tower-action-row__description tower-mono fullWordWrap">
							{{ group.id }}
						</span>
					</span>
				</q-btn>
			</li>
		</ul>
	</div>
</template>

<script lang="ts" setup>
import { isAxiosError } from 'axios';
import { towerAxios } from 'boot/axios';
import {
	nextTick,
	onBeforeUnmount,
	ref,
	shallowRef,
	useTemplateRef,
	watch,
} from 'vue';
import type { QBtn } from 'quasar';
import { providerApi } from './providers';

interface DirectoryGroup {
	id: string;
	displayName: string;
}

const { providerId } = defineProps<{ providerId: string }>();
const emit = defineEmits<{ select: [group: DirectoryGroup] }>();
const searchButton = useTemplateRef<QBtn>('searchButton');
const prefix = ref('');
const pending = ref(false);
const status = ref('');
const results = shallowRef<DirectoryGroup[]>([]);
let active: AbortController | undefined;
let popup: Window | null = null;
let timer: number | undefined;

function stop() {
	active?.abort();
	active = undefined;
	window.clearTimeout(timer);
	popup?.close();
	popup = null;
	pending.value = false;
}

watch(
	prefix,
	() => {
		stop();
		status.value = '';
		results.value = [];
	},
	{ flush: 'sync' },
);
onBeforeUnmount(stop);

function finish(message: string) {
	stop();
	status.value = message;
	void nextTick(() => searchButton.value?.$el.focus());
}

const failed =
	'Could not search Entra groups. Check the registration and tenant consent for Group.ReadBasic.All, or enter an Object ID.';

async function search() {
	if (pending.value || prefix.value.trim().length < 2) return;
	results.value = [];
	const opened = window.open(
		'about:blank',
		'_blank',
		'popup,width=620,height=760',
	);
	if (!opened) {
		status.value = 'Allow pop-ups to search Entra groups.';
		return;
	}
	opened.opener = null;
	popup = opened;
	const controller = new AbortController();
	active = controller;
	pending.value = true;
	status.value = 'Complete Microsoft sign-in in the separate window.';
	const path = `${providerApi}/${providerId}`;
	const request = { signal: controller.signal };
	try {
		const { data } = await towerAxios.post(
			path + '/group-search',
			{ prefix: prefix.value.trim() },
			request,
		);
		if (active !== controller) return;
		opened.location.href = data.url;
		const expires = Date.parse(data.expiresAt);
		const poll = async () => {
			try {
				const response = await towerAxios.post(
					path + '/group-search-result',
					{ searchId: data.searchId },
					request,
				);
				if (active !== controller) return;
				const answer = response.data;
				if (answer.status === 'pending' && Date.now() < expires) {
					timer = window.setTimeout(poll, 800);
				} else if (answer.status === 'verified') {
					results.value = answer.groups;
					const count = results.value.length;
					finish(
						answer.hasMore
							? `Showing ${count} groups. Enter a longer name to narrow the results.`
							: count === 0
								? 'No Entra groups match this name.'
								: `${count} matching ${count === 1 ? 'group' : 'groups'}.`,
					);
				} else if (answer.status === 'failed') {
					finish(failed);
				} else {
					finish('The search expired or the provider changed. Search again.');
				}
			} catch {
				if (active === controller) finish(failed);
			}
		};
		timer = window.setTimeout(poll, 500);
	} catch (error) {
		if (active !== controller) return;
		finish(
			isAxiosError(error) && error.response?.status === 403
				? 'Administrator permission is required to search Entra groups.'
				: failed,
		);
	}
}
</script>
